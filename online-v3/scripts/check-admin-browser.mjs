import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { mkdtemp, writeFile, readFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { browserFixtures } from "./admin-fixtures.mjs";
import { createSurveyServer } from "../server/index.mjs";
import { createAuth } from "../server/auth.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = resolve(root, "..", ".tools", "admin-browser");
const dataDir = await mkdtemp(join(tmpdir(), "xindong-admin-browser-"));
const rows = browserFixtures(),
  password = randomBytes(18).toString("base64url");
await mkdir(output, { recursive: true });
await writeFile(join(dataDir, "submissions-v3.json"), JSON.stringify(rows));
await createAuth(dataDir, password);
const server = createSurveyServer({
  mode: "admin",
  dataDir,
  publicOrigin: "",
  production: false,
  secureCookie: false,
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true });
const errors = [];
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
    acceptDownloads: true,
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (/content security policy/i.test(message.text()))
      errors.push(message.text());
  });
  await page.goto(origin);
  await page.locator("#password").waitFor({ state: "visible" });
  await page.screenshot({ path: join(output, "login-desktop.png") });
  assert.equal(await page.locator("#dashboard").isVisible(), false);
  await page.locator("#password").fill("incorrect-password");
  await page.locator("#auth-submit").click();
  await page.waitForFunction(() =>
    document.querySelector("#auth-error").textContent.includes("密码不正确"),
  );
  await page.locator("#password").fill(password);
  await page.locator("#auth-submit").click();
  await page.waitForFunction(
    () => document.querySelector("#stats strong")?.textContent === "31",
  );
  const topic = (id) => page.locator(`[data-topic="${id}"]`).click();
  assert.equal(await page.locator("#classroom").isChecked(), false);
  assert.equal(await page.locator("[data-topic]").count(), 6);
  assert.equal(await page.locator("#overview-charts .chart-card").count(), 4);
  await topic("support");
  const scenario = page.locator('[data-question="R03"] select');
  await scenario.selectOption("R03:male");
  await page.locator('[data-question="R03"] .chart-head button').click();
  assert.equal(await page.locator("#variant-select").inputValue(), "R03:male");
  await page.locator("#tab-overview").click();
  await topic("behavior");
  await page.locator(".topic-title button").click();
  assert.equal(await page.locator("#cross-select").inputValue(), "C01-A01");
  assert.equal(await page.locator("#cross-select option").count(), 7);
  assert.match(await page.locator("#cross-result").innerText(), /两题均有效/);
  for (const pair of [
    "D01-U01",
    "D01-R01",
    "D03-U01",
    "C01-A01",
    "U01-R01",
    "F01-U01",
    "F03-U01",
  ]) {
    await page.locator("#cross-select").selectOption(pair);
    assert.match(await page.locator("#cross-result tbody").innerText(), /n =/);
  }
  await page.screenshot({
    path: join(output, "cross-desktop.png"),
    fullPage: true,
  });
  await page.locator("#tab-overview").click();
  await topic("reality");
  assert.equal(await page.locator("#overview-charts .theme-metric").count(), 3);
  assert.match(
    await page.locator("[data-theme=reality] .theme-summary").innerText(),
    /并列最多/,
  );
  await topic("quality");
  assert.equal(await page.locator(".status-list dt").count(), 7);
  assert.equal(await page.locator("#collection-period").inputValue(), "14");
  await page.locator("#collection-period").selectOption("7");
  assert.equal(await page.locator(".daily-trend .trend-day").count(), 7);
  await page.locator("#collection-period").selectOption("30");
  assert.equal(await page.locator(".daily-trend .trend-day").count(), 30);
  assert.equal(await page.locator(".collection-chart svg").count(), 1);
  assert.equal(await page.locator("#question-select option").count(), 41);
  assert.equal(await page.locator("#records tr").count(), 25);
  assert.equal(await page.locator("#password").inputValue(), "");
  await topic("intention");
  await page
    .locator("[data-theme=intention] .theme-metric[data-question=U01]")
    .click();
  assert.equal(await page.locator("#panel-analysis").isVisible(), true);
  assert.equal(await page.locator("#question-select").inputValue(), "U01");
  await page.locator("#question-select").selectOption("D04");
  await page.locator("#next-question").click();
  assert.equal(await page.locator("#question-select").inputValue(), "C01");
  assert.match(
    await page.locator("#question-position").innerText(),
    /第 5 \/ 41 题/,
  );
  assert.match(await page.locator("#question-chart").innerText(), /稳定/);
  await page.locator("#question-select").selectOption("O01");
  assert.equal(await page.locator("#next-question").isDisabled(), true);
  assert.match(
    await page.locator("#question-position").innerText(),
    /第 41 \/ 41 题/,
  );
  await page.locator("#question-select").selectOption("D01");
  assert.equal(await page.locator("#next-question").isEnabled(), true);
  await page.locator("#next-question").click();
  assert.equal(await page.locator("#question-select").inputValue(), "D02");
  await page.locator("#tab-overview").click();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: join(output, "overview-desktop.png"),
    fullPage: true,
  });

  // Trend dates obey the applied scope, including when form edits are pending.
  await topic("quality");
  await page.locator("#more-filters").evaluate((element) => {
    element.open = true;
  });
  await page.locator("#start").fill("2026-11-01");
  await page.locator("#end").fill("2026-11-07");
  await page.locator("#filters button[type=submit]").click();
  await page.waitForFunction(() =>
    document
      .querySelector(".collection-range")
      ?.textContent.startsWith("2026-11-01 至 2026-11-07"),
  );
  assert.equal(await page.locator("#collection-period").inputValue(), "30");
  assert.equal(await page.locator(".daily-trend .trend-day").count(), 7);
  await page.locator(".collection-details > summary").click();
  assert.match(
    await page.locator(".collection-details tbody tr").last().innerText(),
    /31 份/,
  );
  await page.locator("#route").selectOption("M");
  await page.locator('.daily-trend [data-day="2026-11-07"]').click();
  await page.waitForFunction(
    () => document.querySelector("#stats strong")?.textContent === "4",
  );
  assert.equal(await page.locator("#route").inputValue(), "");
  assert.equal(await page.locator("#start").inputValue(), "2026-11-07");
  assert.equal(await page.locator("#end").inputValue(), "2026-11-07");
  assert.equal(await page.locator("#panel-records").isVisible(), true);
  await page.locator("#reset").click();
  await page.waitForFunction(
    () => document.querySelector("#stats strong")?.textContent === "31",
  );

  await page.locator("#tab-records").click();
  await page.locator("#next").click();
  await page.waitForFunction(
    () => document.querySelector("#page-label").textContent === "2 / 2",
  );
  assert.equal(await page.locator("#records tr").count(), 6);
  await page.locator("#eligibility").selectOption("");
  await page.locator("#filters button[type=submit]").click();
  await page.waitForFunction(
    () => document.querySelector("#stats strong")?.textContent === "32",
  );
  assert.equal(await page.locator("#page-label").innerText(), "1 / 2");

  // An unapplied form edit must not silently change the export scope.
  await page.locator("#route").selectOption("M");
  const downloadEvent = page.waitForEvent("download");
  await page.locator("#export-json").click();
  const download = await downloadEvent;
  assert.equal(
    JSON.parse(await readFile(await download.path(), "utf8")).records.length,
    32,
  );
  await page.locator("#filters button[type=submit]").click();
  await page.waitForFunction(
    () => document.querySelector("#stats strong")?.textContent === "4",
  );
  assert.equal(await page.locator("#records tr").count(), 4);
  await page.locator("#tab-cross").click();
  assert.equal(await page.locator("#cross-select").inputValue(), "F03-U01");
  assert.match(
    await page.locator("#cross-result").innerText(),
    /暂无两题均有效/,
  );
  await page.locator("#tab-overview").click();
  await topic("intention");
  assert.equal(
    await page
      .locator("[data-theme=intention] .theme-metric[data-question=U01] strong")
      .textContent(),
    "—",
  );
  await page.locator("#reset").click();
  await page.waitForFunction(
    () => document.querySelector("#stats strong")?.textContent === "31",
  );

  await page.locator("#tab-analysis").click();
  await page.locator("#question-select").selectOption("R03");
  await page.waitForFunction(
    () => document.querySelector("#variant-select").options.length === 3,
  );
  assert.equal(await page.locator("#group-select").isDisabled(), true);
  for (const variant of ["R03:female", "R03:male", "R03:neutral"]) {
    await page.locator("#variant-select").selectOption(variant);
    assert.match(
      await page.locator("#question-chart .chart-subtitle").innerText(),
      /彩礼/,
    );
    assert.ok(
      !(await page.locator("#question-chart").innerText()).includes("NaN"),
    );
  }
  await page.locator("#question-select").selectOption("U01");
  await page.locator("#next-question").click();
  assert.equal(await page.locator("#question-select").inputValue(), "U02");
  await page.locator("#refresh").click();
  await page.waitForFunction(
    () => !document.querySelector("#refresh").disabled,
  );
  assert.equal(await page.locator("#question-select").inputValue(), "U02");
  await page.locator("#question-select").selectOption("U01");
  await page.locator("#group-select").selectOption("gender");
  await page.waitForFunction(
    () => document.querySelectorAll("#comparison-table tbody tr").length === 4,
  );
  assert.match(await page.locator("#comparison-table").innerText(), /n =/);
  await page.screenshot({
    path: join(output, "analysis-desktop.png"),
    fullPage: true,
  });

  // Date filters that match no submissions produce an honest empty state.
  await page.locator("#more-filters").evaluate((element) => {
    element.open = true;
  });
  await page.locator("#start").fill("2025-01-01");
  await page.locator("#end").fill("2025-01-01");
  await page.locator("#filters button[type=submit]").click();
  await page.waitForFunction(
    () => document.querySelector("#stats strong")?.textContent === "0",
  );
  assert.match(
    await page.locator("#question-chart").innerText(),
    /暂无有效选择/,
  );
  assert.ok(
    !(await page.locator("#question-chart").innerText()).includes("NaN"),
  );
  await page.locator("#tab-overview").click();
  assert.equal(await page.locator("#empty-overview").isVisible(), true);
  assert.equal(await page.locator("#cross-result table").count(), 0);
  assert.equal(await page.locator(".theme-card").count(), 0);
  await page.screenshot({ path: join(output, "empty-desktop.png") });
  await page.locator("#reset").click();
  await page.waitForFunction(
    () => document.querySelector("#stats strong")?.textContent === "31",
  );

  // A read failure preserves the last successful scope and reports that explicitly.
  await page.route("**/api/admin/summary?**", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: '{"error":"service_unavailable"}',
    }),
  );
  await page.locator("#refresh").click();
  await page.waitForFunction(() =>
    document
      .querySelector("#dashboard-error")
      .textContent.includes("上次成功读取"),
  );
  assert.equal(await page.locator("#stats strong").first().innerText(), "31");
  await page.unroute("**/api/admin/summary?**");
  await page.locator("#refresh").click();
  await page.waitForFunction(
    () => !document.querySelector("#refresh").disabled,
  );

  // Open-text content remains plain text in the private record dialog.
  await page.locator("#eligibility").selectOption("");
  await page.locator("#filters button[type=submit]").click();
  await page.waitForFunction(
    () => document.querySelector("#stats strong")?.textContent === "32",
  );
  const listing = await (
    await context.request.get(origin + "/api/admin/responses")
  ).json();
  const receipt = rows.find((row) =>
    row.responses.some((r) => r.text?.includes("window.__xss")),
  ).receipt;
  const index = listing.items.findIndex((record) => record.receipt === receipt);
  assert.ok(index >= 0);
  await page.locator("#tab-records").click();
  const trigger = page.locator("#records tr").nth(index).getByRole("button");
  await trigger.click();
  await page.locator("#detail").waitFor({ state: "visible" });
  await page
    .locator("#detail .detail-section")
    .last()
    .evaluate((element) => {
      element.open = true;
    });
  assert.match(
    await page.locator("#detail-body").innerText(),
    /<img src=x onerror=/,
  );
  assert.equal(await page.locator("#detail-body img").count(), 0);
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  await page.screenshot({ path: join(output, "record-desktop.png") });
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#detail").isVisible(), false);
  assert.equal(
    await trigger.evaluate((element) => element === document.activeElement),
    true,
  );

  // Only aggregate charts are scaled. Raw records and downloads must stay real.
  await page.locator("#tab-overview").click();
  await page.locator("#more-filters").evaluate((el) => (el.open = true));
  await page.locator("#classroom").check();
  const waitTotal = (value) =>
    page.waitForFunction(
      (expected) =>
        document.querySelector("#stats strong")?.textContent === expected,
      String(value),
    );
  await waitTotal(247);
  assert.equal(await page.locator("#classroom-notice").count(), 0);
  const cardTitles = ["提交答卷", "今日提交", "填写用时中位数", "补充留言"];
  const titles = page.locator("#stats .stat > span");
  const filterHint = page.locator("#more-filters > summary span");
  assert.deepEqual(await titles.allTextContents(), cardTitles);
  assert.doesNotMatch(await page.locator("#stats").innerText(), /演示|折算/);
  assert.match(await filterHint.innerText(), /课堂演示 · 按 247 份折算/);
  const downloadReal = page.waitForEvent("download");
  await page.locator("#export-json").click();
  assert.equal(
    JSON.parse(await readFile(await (await downloadReal).path(), "utf8"))
      .records.length,
    32,
  );
  await page.locator("#tab-records").click();
  await waitTotal(32);
  assert.match(await filterHint.innerText(), /当前为实收记录/);
  assert.equal(await page.locator("#result-count").innerText(), "32 份");
  await page.locator("#tab-analysis").click();
  await waitTotal(247);
  await page.locator("#question-select").selectOption("D01");
  assert.match(
    await page.locator("#question-chart .chart-meta").innerText(),
    /247 人/,
  );
  await page.waitForFunction(() =>
    document
      .querySelector("#comparison-table tbody")
      ?.innerText.includes("折算 85 人 · 实收 11 人"),
  );
  await page.locator("#tab-cross").click();
  await page.locator("#cross-select").selectOption("D01-R01");
  assert.match(
    await page.locator("#cross-result .cross-total").innerText(),
    /247 人/,
  );
  await page.locator("#route").selectOption("M");
  await page.locator("#filters button[type=submit]").click();
  await waitTotal(31);
  assert.equal(await page.locator("#classroom").isChecked(), true);
  await page.locator("#classroom").uncheck();
  await waitTotal(4);
  assert.deepEqual(await titles.allTextContents(), cardTitles);
  assert.equal(await filterHint.innerText(), "日期、学习阶段、性别");
  await page.locator("#route").selectOption("");
  await page.locator("#filters button[type=submit]").click();
  await waitTotal(32);
  await page.locator("#classroom").check();
  await waitTotal(247);
  await page.locator("#refresh").click();
  await page.waitForFunction(
    () => !document.querySelector("#refresh").disabled,
  );
  await waitTotal(247);
  await page.locator("#more-filters").evaluate((el) => (el.open = false));
  assert.equal(await filterHint.isVisible(), true);
  assert.match(await filterHint.innerText(), /课堂演示 · 按 247 份折算/);
  const widths = [320, 390, 768, 1440];
  for (const demo of [true, false]) {
    if (!demo) {
      await page.locator("#more-filters > summary").click();
      await page.locator("#classroom").uncheck();
      await waitTotal(32);
      await page.locator("#more-filters > summary").click();
    }
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      for (const tab of ["overview", "analysis", "cross", "records"]) {
        await page.locator("#tab-" + tab).click();
        if (tab === "overview") {
          if (demo && (width === 390 || width === 1440)) {
            await topic("profile");
            await page.locator("#stats").evaluate((el) => el.scrollIntoView());
            await page.screenshot({
              path: join(output, `classroom-${width}.png`),
            });
          }
          for (const id of [
            "profile",
            "intention",
            "behavior",
            "reality",
            "support",
            "quality",
          ]) {
            await topic(id);
            assert.ok(
              await page.evaluate(
                () => document.documentElement.scrollWidth <= innerWidth + 1,
              ),
              id + " overflows at " + width,
            );
          }
        }
        const layout = await page.evaluate(() => ({
          viewport: innerWidth,
          page: document.documentElement.scrollWidth,
        }));
        assert.ok(
          layout.page <= layout.viewport + 1,
          `${tab} overflows at ${width}: ${JSON.stringify(layout)}`,
        );
      }
      if (!demo && width === 390) {
        await page.locator("#tab-cross").click();
        await page.screenshot({
          path: join(output, "cross-mobile.png"),
          fullPage: true,
        });
        await page.locator("#tab-overview").click();
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({
          path: join(output, "overview-mobile.png"),
          fullPage: true,
        });
        await page.locator("#tab-analysis").click();
        await page.screenshot({
          path: join(output, "analysis-mobile.png"),
          fullPage: true,
        });
      }
    }
  }
  await page.locator("#more-filters").evaluate((el) => (el.open = true));
  await page.locator("#classroom").check();
  await page.locator("#tab-overview").click();
  await waitTotal(247);
  await page.locator("#tab-overview").focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(
    await page.locator("#tab-analysis").getAttribute("aria-selected"),
    "true",
  );
  await page.locator("#logout").click();
  await page.locator("#auth").waitFor({ state: "visible" });
  assert.equal(await page.locator("#classroom").isChecked(), false);
  assert.equal(await page.locator("#records tr").count(), 0);
  assert.equal(await page.locator("#cross-result").textContent(), "");
  assert.equal(await page.locator("#stats").innerText(), "");
  assert.equal(await page.locator("#next-question").isDisabled(), true);
  assert.equal(
    (await context.request.get(origin + "/api/admin/summary")).status(),
    401,
  );
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify({
      passed: true,
      fixtureRows: rows.length,
      defaultEnrolled: 31,
      questionCount: 41,
      viewports: widths,
      screenshots: output,
    }),
  );
} finally {
  await browser.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await rm(dataDir, { recursive: true, force: true });
}
