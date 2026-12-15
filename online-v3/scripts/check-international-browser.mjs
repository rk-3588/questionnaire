import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createSurveyServer } from "../server/index.mjs";
import { createAuth } from "../server/auth.mjs";
const out = fileURLToPath(
  new URL("../../.tools/international-browser/", import.meta.url),
);
const dataDir = await mkdtemp(join(tmpdir(), "intl-ui-"));
const servers = [];
const listen = async (mode) => {
  const server = createSurveyServer({
    mode,
    dataDir,
    production: false,
    publicOrigin: "",
    secureCookie: false,
  });
  servers.push(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
};
const browser = await chromium.launch({ headless: true });
try {
  await mkdir(out, { recursive: true });
  const password = randomUUID();
  await createAuth(dataDir, password);
  const pub = await listen("public"),
    admin = await listen("admin");
  const page = await browser.newPage({
    reducedMotion: "reduce",
    acceptDownloads: true,
  });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const action = (name) =>
    page
      .locator('[data-action="' + name + '"]')
      .first()
      .click();
  const select = (id, v) => page.selectOption("#field-" + id, v);
  const answer = (v) =>
    page
      .locator('input[value="' + v + '"]')
      .locator("..")
      .click();
  const capture = async (name) => {
    const width = page.viewportSize().width;
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
      name + width + " overflow",
    );
    await page.screenshot({
      path: join(out, name + "-" + width + ".png"),
      fullPage: true,
    });
  };
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: width > 760 ? 940 : 820 });
    await page.goto(pub + "/international");
    await page.waitForSelector('[data-action="start"]');
    await capture("home");
    await action("zh");
    await capture("zh");
    await action("privacy");
    await action("close");
    await action("en");
    await action("start");
    await capture("first");
    await select("D02", "not_enrolled");
    await action("next");
    await action("correct");
    await select("D02", "undergrad");
    await select("I01", "ES");
    await select("I02", "CN");
    await select("I03", "one_three");
    await action("zh");
    assert.equal(await page.inputValue("#field-I01"), "ES");
    await action("next");
    await select("D04", "never");
    await select("D03", "never");
    await action("en");
    await capture("profile");
    await action("next");
    await answer("yes");
    await action("zh");
    await capture("choice");
    assert.equal(await page.locator("input:checked").inputValue(), "yes");
    await action("en");
    await page.reload();
    await action("start");
    assert.equal(await page.locator("input:checked").inputValue(), "yes");
    await action("next");
    await answer("neutral");
    await action("next");
    await action("skip");
    await answer("no");
    await action("next");
    await answer("medium");
    await action("next");
    await answer("relationship");
    await answer("practical");
    await answer("family");
    assert.equal(await page.locator("input:checked").count(), 2);
    await capture("multi");
    await answer("none");
    assert.equal(await page.locator("input:checked").count(), 1);
    await answer("family");
    await action("next");
    await action("skip");
    for (const choice of ["same_city", "rent", "both_adjust"]) {
      await answer(choice);
      await action("next");
    }
    await page.fill("#comment", "<img src=x> 春天 ☀");
    await action("zh");
    await action("en");
    await action("next");
    assert.equal(await page.locator(".answer-row").count(), 19);
    assert.equal(await page.locator(".answer-row img").count(), 0);
    await capture("review");
    if (width === 1440) {
      await action("zh");
      await page.evaluate(() =>
        Object.defineProperty(crypto, "randomUUID", { value: undefined }),
      );
      await action("submit");
      await page.waitForSelector(".done-page");
      const rows = JSON.parse(
        await readFile(
          join(dataDir, "submissions-international-v1.json"),
          "utf8",
        ),
      );
      assert.equal(rows[1].language, "zh");
      assert.equal(rows[1].answers.U01.values[0], "neutral");
      assert.equal(rows[1].answers.F02.values[0], "family");
      continue;
    }
    await page.locator('button[data-id="D04"]').click();
    await select("D04", "married");
    await action("next");
    assert.equal(await page.locator(".answer-row").count(), 15);
    if (width === 390) {
      await page.route(
        "**/api/international/submissions",
        async (route) => {
          const res = await route.fetch();
          assert.equal(res.status(), 201);
          await route.abort();
        },
        { times: 1 },
      );
      await action("submit");
      await page.waitForSelector("#failure");
      await page.reload();
      await action("start");
      await action("zh");
      await action("submit");
      await page.waitForSelector(".done-page");
      await capture("done");
      const rows = JSON.parse(
        await readFile(
          join(dataDir, "submissions-international-v1.json"),
          "utf8",
        ),
      );
      assert.equal(rows.length, 1);
      assert.equal(rows[0].language, "en");
      assert.equal(rows[0].answers.I01.values[0], "ES");
      assert.equal(rows[0].answers.O01.text, "<img src=x> 春天 ☀");
      assert.equal(rows[0].answers.U01, undefined);
      assert.equal(rows[0].answers.F02, undefined);
      await action("home");
    } else {
      await action("home");
      page.once("dialog", (d) => d.accept());
      await action("clear");
    }
  }
  await page.goto(admin);
  await page.fill("#password", password);
  await page.click("#auth-submit");
  await page.locator("#international summary").click();
  await page.waitForFunction(() =>
    document
      .querySelector("#international-count")
      .textContent.includes("实收 2 份"),
  );
  for (const format of ["csv", "json"]) {
    const download = page.waitForEvent("download");
    await page.locator('#international a[href$="=' + format + '"]').click();
    assert.equal(
      (await download).suggestedFilename().endsWith("." + format),
      true,
    );
  }
  await page.click("#logout");
  await page.waitForSelector("#auth");
  assert.deepEqual(errors, []);
  console.log("International browser checks passed", out);
} finally {
  await browser.close();
  for (const server of servers) server.close();
  await rm(dataDir, { recursive: true, force: true });
}
