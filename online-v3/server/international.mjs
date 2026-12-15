import {
  VERSION,
  IDS,
  NEUTRAL,
  pathFor,
  question,
} from "../public/international/core.mjs";
import {
  SURVEY_VERSION,
  SCHEMA_VERSION,
  validateSubmission,
} from "../public/survey-core.mjs";

const fields = new Set([
  "surveyVersion",
  "language",
  "submissionId",
  "consent",
  "answers",
  "skipped",
  "durationSeconds",
]);
const plain = (value) =>
  value && typeof value === "object" && !Array.isArray(value);
const fail = (reason) => ({ ok: false, errors: [reason] });

export function validateInternational(input) {
  if (!plain(input) || Object.keys(input).some((key) => !fields.has(key)))
    return fail("invalid_payload");
  if (input.surveyVersion !== VERSION) return fail("unsupported_version");
  if (!["en", "zh"].includes(input.language)) return fail("invalid_language");
  const { answers, skipped } = input;
  if (
    !plain(answers) ||
    !Array.isArray(skipped) ||
    new Set(skipped).size !== skipped.length
  )
    return fail("invalid_answers");
  const path = pathFor(answers);
  if (
    Object.keys(answers).some((id) => !path.includes(id)) ||
    skipped.some((id) => !path.includes(id) || Object.hasOwn(answers, id))
  )
    return fail("invalid_path");

  // Validate the shared questions against V3, without storing anything in V3.
  const shared = (id) => !id.startsWith("I");
  const result = validateSubmission({
    submissionId: input.submissionId,
    consent: input.consent,
    durationSeconds: input.durationSeconds,
    surveyVersion: SURVEY_VERSION,
    schemaVersion: SCHEMA_VERSION,
    answers: Object.fromEntries(
      Object.entries(answers).filter(([id]) => shared(id)),
    ),
    skipped: skipped.filter(shared),
    neutralQuestions: NEUTRAL,
  });
  if (!result.ok) return result;
  const core = result.data;
  const normalized = core.answers;
  const responses = [];
  for (const id of IDS) {
    if (shared(id)) {
      const record = core.responses.find((r) => r.id === id);
      if (id === "O01" && record.values.includes("write") && !record.text)
        return fail("empty_text");
      responses.push(record);
      continue;
    }
    const q = question(id);
    const r = {
      id,
      title: q.title,
      type: q.type,
      variant: q.variant,
      values: [],
      labels: [],
      status: skipped.includes(id) ? "skipped" : "unanswered",
    };
    if (Object.hasOwn(answers, id)) {
      const a = answers[id];
      if (
        !plain(a) ||
        Object.keys(a).length !== 1 ||
        !Array.isArray(a.values) ||
        a.values.length !== 1
      )
        return fail("invalid_background");
      const option = q.options.find((o) => o.value === a.values[0]);
      if (!option) return fail("invalid_background");
      normalized[id] = { values: [option.value] };
      r.values = [option.value];
      r.labels = [option.label];
      r.status = ["declined", "not_applicable"].includes(option.value)
        ? option.value
        : "answered";
    }
    responses.push(r);
  }
  if (!Object.keys(normalized).length) return fail("empty_submission");
  return {
    ok: true,
    data: {
      ...core,
      surveyVersion: VERSION,
      schemaVersion: 1,
      language: input.language,
      skipped: path.filter((id) => skipped.includes(id)),
      responses,
    },
  };
}

export function internationalCSV(rows, csvCell) {
  const line = (fields) => fields.map(csvCell).join(",");
  const header = [
    "receipt",
    "createdAt",
    "language",
    "eligibility",
    "route",
    "durationSeconds",
    ...IDS.flatMap((id) => [
      id + "_status",
      id + "_code",
      id + " " + question(id).title,
    ]),
  ];
  return (
    "\uFEFF" +
    [
      line(header),
      ...rows.map((row) =>
        line([
          row.receipt,
          row.createdAt,
          row.language,
          row.eligibility,
          row.route,
          row.durationSeconds,
          ...IDS.flatMap((id) => {
            const r = row.responses.find((item) => item.id === id);
            return [
              r.status,
              r.values.join("|"),
              r.text || r.labels.join("；"),
            ];
          }),
        ]),
      ),
    ].join("\r\n")
  );
}
