import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { createSurveyServer } from "../server/index.mjs";
import { validateInternational } from "../server/international.mjs";
import {
  VERSION,
  IDS,
  question,
  pathFor,
} from "../public/international/core.mjs";
import { validateSubmission, resolveQuestion } from "../public/survey-core.mjs";
import { createAuth } from "../server/auth.mjs";

const choice = (...values) => ({ values });
function sample() {
  return {
    surveyVersion: VERSION,
    submissionId: randomUUID(),
    language: "en",
    durationSeconds: 123,
    consent: true,
    answers: {
      D02: choice("undergrad"),
      I01: choice("MX"),
      I02: choice("CN"),
      I03: choice("one_three"),
      I04: choice("age_21_23"),
      D01: choice("female"),
      D03: choice("partner"),
      D04: choice("never"),
      C01: choice("yes"),
      U01: choice("neutral"),
      F02: choice("practical", "relationship"),
      V01: choice("distance"),
      O01: { values: ["write"], text: "=2+3" },
    },
    skipped: ["U02"],
  };
}
test("All translations preserve codes and V3 question variants", () => {
  for (const id of IDS) {
    const a = question(id, "zh"),
      b = question(id, "en");
    assert.ok(
      b.title &&
        b.options.every((o) => o.label && !/\p{Script=Han}/u.test(o.label)),
    );
    assert.deepEqual(
      [...a.options.map((o) => o.value)].sort(),
      [...b.options.map((o) => o.value)].sort(),
    );
    assert.equal(new Set(a.options.map((o) => o.value)).size, a.options.length);
    if (!id.startsWith("I"))
      assert.deepEqual(a.options, resolveQuestion(id).options);
  }
  assert.equal(
    question("I01").options.filter((o) => o.value.length === 2).length,
    249,
  );
});
test("Routing, missingness, multilingual labels and validation stay separate from V3", () => {
  const payload = sample(),
    { data } = validateInternational(payload);
  assert.equal(validateSubmission(payload).ok, false);
  assert.equal(data.route, "B");
  const row = (id) => data.responses.find((r) => r.id === id);
  assert.equal(row("U02").status, "skipped");
  assert.equal(row("F01").status, "unanswered");
  assert.equal(row("V01").variant, "V01:neutral");
  assert.equal(row("I02").values[0], "CN");
  assert.equal(row("O01").text, "=2+3");
  for (const patch of [
    { consent: false },
    { language: "fr" },
    { skipped: ["I01"] },
    { skipped: ["X01"] },
    { durationSeconds: -1 },
    { answers: {} },
    { notes: "unknown" },
  ])
    assert.equal(validateInternational({ ...payload, ...patch }).ok, false);
  for (const patch of [
    { I01: choice("XX") },
    { I02: choice("CN", "US") },
    { I03: { values: ["none"], email: "no" } },
    { D02: choice("not_enrolled") },
    { A01: choice("yes") },
    { D04: choice("married") },
    { F02: choice("relationship", "none") },
    { F02: choice("relationship", "family", "practical") },
    { O01: { values: ["write"], text: "x".repeat(151) } },
  ])
    assert.equal(
      validateInternational({
        ...payload,
        answers: { ...payload.answers, ...patch },
      }).ok,
      false,
    );
  const married = {
    D04: choice("married"),
    I01: choice("declined"),
    V02: choice("cannot_imagine"),
  };
  const result = validateInternational({
    ...payload,
    language: "zh",
    answers: married,
    skipped: [],
  });
  assert.equal(result.data.eligibility, "unknown");
  assert.deepEqual(
    result.data.responses
      .filter((r) => r.status === "not_shown")
      .map((r) => r.id),
    ["U01", "U02", "F02", "F03"],
  );
  assert.equal(pathFor(married).length, 15);
  assert.equal(
    result.data.responses.find((r) => r.id === "I01").status,
    "declined",
  );
  assert.equal(
    result.data.responses.find((r) => r.id === "V02").status,
    "cannot_imagine",
  );
});

test("Real endpoints isolate submissions, protect exports and handle retries", async (t) => {
  const dataDir = await mkdtemp(join(tmpdir(), "intl-check-"));
  t.after(() => rm(dataDir, { recursive: true, force: true }));
  const password = randomUUID();
  await createAuth(dataDir, password);
  const serve = async (mode) => {
    const server = createSurveyServer({
      mode,
      dataDir,
      production: false,
      publicOrigin: "",
      secureCookie: false,
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => server.close());
    return "http://127.0.0.1:" + server.address().port;
  };
  const pub = await serve("public"),
    admin = await serve("admin");
  const send = (base, path, body, origin = base) =>
    fetch(base + path, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const path = "/api/international/submissions",
    endpoint = "/api/admin/international",
    payload = sample();
  assert.equal((await fetch(pub + "/international/")).status, 200);
  assert.equal((await fetch(admin + "/international")).status, 404);
  assert.equal((await fetch(pub + endpoint)).status, 404);
  assert.equal((await fetch(admin + endpoint + "/export")).status, 401);
  assert.equal((await send(pub, path, payload, admin)).status, 403);
  assert.equal((await send(admin, path, payload)).status, 404);
  assert.equal((await send(pub, "/api/submissions", payload)).status, 400);
  assert.equal(
    (await send(pub, path, { ...payload, consent: false })).status,
    400,
  );
  const sent = await Promise.all([
    send(pub, path, payload),
    send(pub, path, payload),
  ]);
  assert.deepEqual(sent.map((r) => r.status).sort(), [200, 201]);
  assert.equal((await sent[0].json()).receipt, (await sent[1].json()).receipt);
  assert.equal(
    (await send(pub, path, { ...payload, language: "zh" })).status,
    409,
  );
  const saved = JSON.parse(
    await readFile(join(dataDir, "submissions-international-v1.json"), "utf8"),
  );
  assert.equal(saved.length, 1);
  assert.ok(!(await readdir(dataDir)).includes("submissions-v3.json"));
  const login = await send(admin, "/api/admin/login", { password });
  const headers = { cookie: login.headers.get("set-cookie").split(";")[0] };
  const get = (suffix) => fetch(admin + endpoint + suffix, { headers });
  assert.equal(
    (await (await fetch(admin + "/api/admin/summary", { headers })).json())
      .total,
    0,
  );
  assert.deepEqual(await (await get("")).json(), { total: 1, enrolled: 1 });
  const exported = await get("/export?format=json");
  assert.match(exported.headers.get("cache-control"), /no-store/);
  const json = await exported.json();
  assert.equal(json.records.length, 1);
  assert.ok(!("payloadHash" in json.records[0]));
  const csv = await (await get("/export?format=csv")).text();
  assert.match(csv, /I01_status/);
  assert.match(csv, /"'=2\+3"/);
  assert.match(csv, /"MX"/);
});
