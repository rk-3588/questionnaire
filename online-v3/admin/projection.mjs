// Browser-only classroom view. Only aggregated counts are projected. Proportions,
// rankings, timestamps and durations always describe the original observations.
export const TARGET = 247;

const sum = (values) => values.reduce((a, b) => a + b, 0);

// Largest remainders keep each exclusive partition equal to its displayed base.
function split(counts, target) {
  const total = sum(counts);
  if (!total) return counts.map(() => 0);
  const result = counts.map((n) => Math.floor((n * target) / total));
  const order = counts.map((n, i) => ({ i, remainder: (n * target) % total }));
  order.sort((a, b) => b.remainder - a.remainder);
  for (const { i } of order.slice(0, target - sum(result))) result[i]++;
  return result;
}

function distribute(items, total, multiFactor) {
  const counts = multiFactor
    ? items.map((item) => Math.round(item.count * multiFactor))
    : split(
        items.map((item) => item.count),
        total,
      );
  items.forEach((item, i) => {
    item.count = Math.min(counts[i], total);
  });
}

function projectScope(scope, total) {
  [scope.eligible, scope.notShown, scope.scopeExcluded] = split(
    [scope.eligible, scope.notShown, scope.scopeExcluded],
    total,
  );
  [scope.valid, scope.missing] = split(
    [scope.valid, scope.missing],
    scope.eligible,
  );
}

// Reconcile row rounding with the column distribution where the observed cells
// permit a transfer. Never introduce a choice into an originally empty cell.
function balanceColumns(groups, original, total) {
  const desired = split(
    original[0].map((_, j) => sum(original.map((row) => row[j]))),
    total,
  );
  const delta = desired.map(
    (n, j) => n - sum(groups.map((g) => g.counts[j].count)),
  );
  while (delta.some((n) => n > 0)) {
    let best;
    for (const [i, group] of groups.entries()) {
      if (!group.valid) continue;
      const size = sum(original[i]);
      const error = (j) =>
        group.counts[j].count - (original[i][j] * group.valid) / size;
      for (const [from, surplus] of delta.entries()) {
        if (surplus >= 0 || !group.counts[from].count) continue;
        for (const [to, deficit] of delta.entries()) {
          if (deficit <= 0 || !original[i][to]) continue;
          const cost = error(to) - error(from);
          if (!best || cost < best.cost) best = { group, from, to, cost };
        }
      }
    }
    if (!best) return;
    const { group, from, to } = best;
    group.counts[from].count--;
    group.counts[to].count++;
    delta[from]++;
    delta[to]--;
  }
}

function projectGroups(groups, total, multiCounts) {
  const original = groups.map((g) => g.counts.map((c) => c.count));
  const sizes = split(
    groups.map((g) => g.valid),
    total,
  );
  groups.forEach((group, i) => {
    group.observedValid = group.valid;
    group.valid = sizes[i];
    if (!multiCounts) distribute(group.counts, group.valid);
  });
  if (multiCounts) {
    // Multiple answers can overlap. Allocate each option independently.
    multiCounts.forEach(({ count }, j) => {
      const projected = split(
        original.map((row) => row[j]),
        count,
      );
      const capped = projected.map((n, i) => Math.min(n, sizes[i]));
      let remaining = count - sum(capped);
      for (const [i, group] of groups.entries()) {
        const extra = original[i][j]
          ? Math.min(remaining, sizes[i] - capped[i])
          : 0;
        group.counts[j].count = capped[i] + extra;
        remaining -= extra;
      }
    });
  } else if (groups.length) balanceColumns(groups, original, total);
}

export function projectComparison(data, question) {
  const view = structuredClone(data);
  projectGroups(
    view.groups,
    question.valid,
    question.type === "multi" ? question.variants[0].counts : null,
  );
  return view;
}

const omitted = new Set([
  "declined",
  "not_applicable",
  "cannot_imagine",
  "skipped",
  "unanswered",
]);
function projectQuestion(q, total, factor) {
  q.validRate = q.shown ? Math.round((q.valid / q.shown) * 1000) / 10 : null;
  const missing = q.variants.map((v) => v.shown - v.valid);
  [q.shown, q.notShown, q.scopeExcluded] = split(
    [q.shown, q.notShown, q.scopeExcluded],
    total,
  );
  [q.valid] = split([q.valid, sum(missing)], q.shown);
  const valid = split(
    q.variants.map((v) => v.valid),
    q.valid,
  );
  const absent = split(missing, q.shown - q.valid);
  q.statuses = {};
  q.variants.forEach((v, i) => {
    v.valid = valid[i];
    v.shown = valid[i] + absent[i];
    for (const [excluded, count] of [
      [true, absent[i]],
      [false, valid[i]],
    ]) {
      const keys = Object.keys(v.statuses).filter(
        (key) => omitted.has(key) === excluded,
      );
      const sizes = split(
        keys.map((key) => v.statuses[key]),
        count,
      );
      keys.forEach((key, j) => {
        v.statuses[key] = sizes[j];
        q.statuses[key] = (q.statuses[key] || 0) + sizes[j];
      });
    }
    if (q.type !== "text")
      distribute(v.counts, v.valid, q.type === "multi" ? factor : null);
  });
  if (q.type === "text") q.textCount = q.valid;
}

function projectThemes(view) {
  const selected = {
    C01: ["yes"],
    U01: ["yes"],
    R01: ["yes"],
    F01: ["large", "very_large"],
    F02: ["practical"],
    F03: ["want"],
    H01: ["none"],
  };
  for (const theme of view.themes) {
    for (const metric of [theme.summary, ...theme.metrics]) {
      const q = view.questionStats.find((q) => q.id === metric.questionId);
      metric.valid = q.valid;
      const options = q.variants[0].counts;
      if (metric.kind === "leaders") {
        const leaders = metric.choices.map(
          (c) => options.find((o) => o.value === c.value).count,
        );
        metric.count = leaders[0] || 0;
        if (new Set(leaders).size > 1) metric.tiedCounts = leaders;
      } else {
        const values = selected[q.id];
        const count = sum(
          options.filter((o) => values.includes(o.value)).map((o) => o.count),
        );
        metric.count =
          q.id === "H01" && metric === theme.metrics[0]
            ? q.valid - count
            : count;
      }
    }
  }
}

export function projectSummary(source, base) {
  if (!Number.isSafeInteger(base) || base <= 0 || source.total > base)
    throw Error("演示基数已变化，请刷新数据。");
  const factor = TARGET / base;
  const scale = (n) => Math.round(n * factor);
  const view = structuredClone(source);
  view.total = scale(source.total);
  [view.eligible, view.unknown] = split(
    [source.eligible, source.unknown],
    view.total,
  );
  for (const groups of Object.values(view.composition))
    distribute(groups, view.total);
  for (const q of view.questionStats) projectQuestion(q, view.total, factor);
  view.textCount = view.questionStats.find((q) => q.type === "text").textCount;
  projectThemes(view);
  for (const pair of view.crosses) {
    projectScope(pair, view.total);
    projectGroups(pair.groups, pair.valid);
  }
  const { core, peak, durations } = view.quality;
  projectScope(core, view.total);
  view.durationCount = scale(source.durationCount);
  distribute(durations, view.durationCount);
  peak.count = scale(peak.count);
  const collection = view.collection;
  const [opening, ...daily] = split(
    [collection.openingTotal, ...collection.days.map((d) => d.count)],
    scale(collection.totalThroughEnd),
  );
  let cumulative = (collection.openingTotal = opening);
  collection.days.forEach((day, i) => {
    day.count = daily[i];
    day.cumulative = cumulative += day.count;
  });
  collection.totalThroughEnd = cumulative;
  for (const day of view.trend)
    day.count =
      collection.days.find((d) => d.day === day.day)?.count ?? scale(day.count);
  const today = new Date(Date.parse(view.generatedAt) + 8 * 3600000)
    .toISOString()
    .slice(0, 10);
  view.today =
    collection.days.find((day) => day.day === today)?.count ??
    scale(view.today);
  return view;
}
