import {
  projectComparison,
  projectSummary,
  TARGET,
} from "./projection.mjs?v=classroom-1";

const $ = (id) => document.getElementById(id);
const routeNames = {
  A: "暂无已确认伴侣",
  B: "有伴侣、目前非已婚",
  M: "目前已婚",
  G: "关系或婚姻状态未透露",
};
const statusNames = {
  answered: "已回答",
  declined: "不愿回答",
  unsure: "尚未确定",
  not_applicable: "不适用",
  cannot_imagine: "难以代入",
  not_experienced: "没有相关经历",
  skipped: "主动跳过",
  unanswered: "未作答",
  not_shown: "按分支未展示",
  routed_not_applicable: "按分支未展示",
};
const excluded = new Set([
  "declined",
  "not_applicable",
  "cannot_imagine",
  "skipped",
  "unanswered",
]);
const errorNames = {
  invalid_credentials: "密码不正确，请重新输入。",
  too_many_attempts: "尝试次数较多，请稍后再试。",
  admin_not_configured: "管理员尚未配置，请联系服务器负责人完成设置。",
  password_length: "密码需要 12—128 个字符。",
  already_configured: "管理员已设置，请刷新后登录。",
  same_origin_required: "请求来源不匹配，请从后台地址重新打开。",
  csrf_required: "登录状态已变化，请退出后重新登录。",
  invalid_filter: "请检查筛选条件和起止日期。",
  invalid_pagination: "页码不正确，请重新筛选。",
  service_unavailable: "暂时未能读取数据，请稍后重试。",
  setup_local_only: "首次设置仅支持本机操作。",
};
let csrf = "",
  setup = false,
  authenticated = false,
  actual = null,
  classroomBase = 0,
  summaryData = null;
let applied = new URLSearchParams("eligibility=enrolled"),
  page = 1,
  pages = 1,
  loadSeq = 0,
  comparisonSeq = 0;
let collectionDays = 14;
const number = (n) => new Intl.NumberFormat("zh-CN").format(n);
const percent = (value) =>
  value === null || value === undefined ? "—" : `${value.toFixed(1)}%`;
const dateTime = (value) =>
  value
    ? new Date(value).toLocaleString("zh-CN", {
        timeZone: "Asia/Shanghai",
        hour12: false,
      })
    : "暂无";
const duration = (seconds) =>
  seconds === null || seconds === undefined || seconds <= 0
    ? "—"
    : seconds < 60
      ? `${seconds} 秒`
      : `${Math.floor(seconds / 60)} 分${seconds % 60 ? ` ${seconds % 60} 秒` : ""}`;
function el(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}
function enableExports(enabled) {
  for (const format of ["csv", "json"])
    $("export-" + format).disabled = !enabled;
}

function showLogin() {
  authenticated = false;
  csrf = "";
  actual = null;
  classroomBase = 0;
  $("classroom").checked = false;
  $("classroom").disabled = true;
  summaryData = null;
  loadSeq++;
  comparisonSeq++;
  $("dashboard").hidden = true;
  $("international").open = false;
  $("international-count").textContent = "";
  $("logout").hidden = true;
  $("auth").hidden = false;
  $("detail").close();
  $("next-question").disabled = true;
  $("question-position").textContent = "";
  for (const id of [
    "stats",
    "overview-charts",
    "cross-result",
    "cross-select",
    "question-chart",
    "comparison-table",
    "records",
    "detail-body",
    "detail-meta",
  ])
    $(id).replaceChildren();
  enableExports(false);
}
async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    cache: "no-store",
    credentials: "same-origin",
    headers: {
      ...(options.body
        ? { "Content-Type": "application/json", "X-CSRF-Token": csrf }
        : {}),
      ...options.headers,
    },
  });
  let data;
  try {
    data = await response.json();
  } catch {
    throw Error("服务返回内容不完整，请稍后刷新。");
  }
  if (!response.ok) {
    if (response.status === 401 && path !== "/api/admin/login") {
      showLogin();
      $("auth-error").textContent = "登录已过期，请重新登录。";
    }
    throw Error(errorNames[data.error] || "请求未完成，请稍后重试。");
  }
  return data;
}
async function session() {
  try {
    const data = await api("/api/admin/session");
    if (data.authenticated) {
      csrf = data.csrfToken;
      authenticated = true;
      $("auth").hidden = true;
      $("dashboard").hidden = false;
      $("logout").hidden = false;
      await load(applied, 1);
      return;
    }
    showLogin();
    setup = data.setupRequired && data.setupAllowed;
    $("auth-title").textContent = setup ? "开启研究工作台。" : "欢迎回来。";
    $("auth-description").textContent = setup
      ? "首次使用，请设置管理员密码。"
      : data.setupRequired
        ? "请先在服务器运行 npm run setup-admin 完成管理员设置。"
        : "登录后查看问卷统计与回答记录。";
    $("auth-form").hidden = data.setupRequired && !data.setupAllowed;
    $("confirm-wrap").hidden = !setup;
    $("confirm").required = setup;
    $("password").autocomplete = setup ? "new-password" : "current-password";
  } catch (error) {
    showLogin();
    $("auth-error").textContent = error.message;
  } finally {
    $("session-loading").hidden = true;
  }
}

function formParams() {
  const params = new URLSearchParams();
  for (const [key, value] of new FormData($("filters")))
    if (value) params.set(key, value);
  return params;
}
function filterCaption(params) {
  const parts = [
    params.get("eligibility") === "enrolled"
      ? "已确认高校在读"
      : params.get("eligibility") === "unknown"
        ? "在读资格未透露"
        : "全部提交（含资格未透露）",
  ];
  for (const key of ["route", "study", "gender"])
    if (params.get(key))
      parts.push(
        $(key).querySelector(`option[value="${params.get(key)}"]`)
          ?.textContent || "已筛选",
      );
  if (params.get("start") || params.get("end"))
    parts.push(
      `${params.get("start") || "不限开始日期"} 至 ${params.get("end") || "不限结束日期"}`,
    );
  return parts.join(" · ");
}
async function load(
  params = applied,
  targetPage = page,
  classroom = Boolean(classroomBase),
) {
  const seq = ++loadSeq,
    listParams = new URLSearchParams(params);
  listParams.set("page", targetPage);
  listParams.set("limit", 25);
  $("dashboard-error").textContent = "";
  $("refresh").disabled = true;
  $("classroom").disabled = true;
  $("refresh").textContent = "正在刷新…";
  $("filter-caption").textContent = "正在读取所选范围…";
  try {
    // The multiplier uses the full collection, never the size of a filtered group.
    const [summary, list, all] = await Promise.all([
      api("/api/admin/summary?" + params),
      api("/api/admin/responses?" + listParams),
      classroom && params.size ? api("/api/admin/summary") : null,
    ]);
    if (seq !== loadSeq || !authenticated) return;
    if (targetPage > list.pages) {
      await load(params, list.pages, classroom);
      return;
    }
    const base = classroom ? (all || summary).total : 0;
    const view = classroom ? projectSummary(summary, base) : summary;
    applied = new URLSearchParams(params);
    page = targetPage;
    pages = list.pages;
    actual = summary;
    classroomBase = base;
    summaryData = view;
    $("filter-caption").textContent = "当前范围：" + filterCaption(applied);
    $("updated-at").textContent = "更新于 " + dateTime(summary.generatedAt);
    renderStats();
    renderOverview();
    renderCrossOptions();
    renderQuestionOptions();
    renderQuestion(true);
    renderRecords(list);
    enableExports(true);
  } catch (error) {
    if (seq !== loadSeq) return;
    $("dashboard-error").textContent =
      error.message + (summaryData ? " 仍显示上次成功读取的筛选结果。" : "");
    $("filter-caption").textContent = summaryData
      ? "当前范围：" + filterCaption(applied)
      : "尚未读取到统计数据。";
  } finally {
    if (seq === loadSeq) {
      $("classroom").checked = Boolean(classroomBase);
      $("classroom").disabled = !summaryData;
      $("refresh").disabled = false;
      $("refresh").textContent = "刷新数据 ↻";
    }
  }
}
function renderStats() {
  if (!summaryData) return;
  const demo = Boolean(classroomBase);
  const projecting = demo && $("panel-records").hidden;
  const d = projecting ? summaryData : actual;
  $("more-filters").querySelector("summary span").textContent = projecting
    ? `课堂演示 · 按 ${TARGET} 份折算`
    : demo
      ? "课堂演示 · 当前为实收记录"
      : "日期、学习阶段、性别";
  for (const format of ["csv", "json"])
    $("export-" + format).textContent =
      `导出${demo ? "实收" : ""} ${format.toUpperCase()} ↓`;
  $("tab-records").textContent = demo ? "实收记录" : "回答记录";
  const items = [
    [
      "提交答卷",
      number(d.total),
      `高校在读 ${number(d.eligible)} · 资格未透露 ${number(d.unknown)}`,
    ],
    ["今日提交", number(d.today), "北京时间 · 当前筛选范围"],
    [
      "填写用时中位数",
      duration(d.medianSeconds),
      `${number(d.durationCount)} 份记录了正数用时`,
    ],
    ["补充留言", number(d.textCount), "有文字补充的答卷 · 仅供授权查看"],
  ];
  $("stats").replaceChildren(
    ...items.map(([title, value, note]) => {
      const card = el("div", undefined, "stat");
      card.append(el("span", title), el("strong", value), el("small", note));
      return card;
    }),
  );
}
function bar(label, count, value, unit = "人") {
  const row = el("span", undefined, "bar-row"),
    caption = el("span", undefined, "bar-label");
  caption.append(
    el("span", label),
    el("span", `${number(count)} ${unit} · ${percent(value)}`, "bar-count"),
  );
  const track = el("span", undefined, "bar-track"),
    fill = el("span", undefined, "bar-fill");
  track.setAttribute("aria-hidden", "true");
  fill.style.width = `${Math.max(0, Math.min(100, value || 0))}%`;
  track.append(fill);
  row.append(caption, track);
  return row;
}
function questionCard(q, variant = q.variants[0]) {
  const card = el("article", undefined, "panel chart-card");
  card.dataset.question = q.id;
  const heading = el("div", undefined, "chart-head");
  heading.append(el("h2", q.title));
  card.append(heading);
  const meta = el("div", undefined, "chart-meta");
  meta.append(
    el(
      "span",
      `${q.type === "text" ? "有文字回答" : "有效选择"} ${number(variant.valid)} 人 / 可回答 ${number(variant.shown)} 人`,
    ),
  );
  if (q.type === "multi") meta.append(el("span", "多选", "type-tag"));
  card.append(meta);
  if (q.hasVariants) card.append(el("p", variant.title, "chart-subtitle"));
  if (q.type === "text")
    card.append(
      el(
        "p",
        classroomBase
          ? "仅折算人数，原文请在“实收记录”查看。"
          : "补充文字保留在单份回答中，请切换“回答记录”查看。",
        "no-values",
      ),
    );
  else {
    if (!variant.valid)
      card.append(el("p", "当前范围暂无有效选择。", "no-values"));
    for (const option of variant.counts)
      card.append(bar(option.label, option.count, option.percent));
  }
  const states = el("div", undefined, "chart-states");
  for (const [state, count] of Object.entries(variant.statuses))
    if (excluded.has(state) && count)
      states.append(
        el("span", `${statusNames[state] || state} ${number(count)}`),
      );
  if (q.notShown)
    states.append(el("span", `按分支未展示 ${number(q.notShown)}`));
  if (q.scopeExcluded)
    states.append(
      el("span", `婚姻状况未明确，另列 ${number(q.scopeExcluded)}`),
    );
  if (states.childNodes.length) card.append(states);
  const notes = [];
  if (q.nonMarriedOnly) notes.push("统计明确目前非已婚者。");
  if (q.type === "multi")
    notes.push("按选择该项的人数计算，百分比之和可超过 100%。");
  if (q.id === "R01") notes.push("包含已有子女者对再生育的想法。");
  if (q.id === "R03") notes.push("个人期望、预计预算和通用安排偏好分别统计。");
  if (notes.length) card.append(el("p", notes.join(""), "chart-footnote"));
  return card;
}
function openQuestion(id, variant) {
  $("question-select").value = id;
  renderQuestion(false, variant);
  switchTab("analysis");
  $("question-select").focus();
}
function sourceText(metric) {
  if (metric.tiedCounts)
    return `并列项折算人数分别为 ${metric.tiedCounts.map(number).join("、")} 人，有效 ${number(metric.valid)} 人`;
  return `${metric.kind === "leaders" && metric.choices.length > 1 ? "每项 " : ""}${number(metric.count)} / ${number(metric.valid)} 人 · ${metric.note}`;
}
function leaderText(metric) {
  if (!metric.valid) return `${metric.label}暂无有效选择。`;
  const choices = metric.choices
    .map((choice) => `“${choice.label}”`)
    .join("、");
  if (metric.tiedCounts)
    return `${metric.label}中，${choices}按原始比例并列最多（各 ${percent(metric.percent)}）。`;
  return `${metric.label}中，${metric.choices.length > 1 ? "并列最多的选择是" : "最多的选择是"}${choices}（${metric.choices.length > 1 ? "每项" : ""}${number(metric.count)} 人，${percent(metric.percent)}）。`;
}
function themeCard(theme, index) {
  const card = el("article", undefined, "panel theme-card");
  card.dataset.theme = theme.id;
  const head = el("div", undefined, "theme-head");
  head.append(
    el("span", `0${index + 1}`, "theme-number"),
    el("h3", theme.title),
  );
  card.append(head);
  const summary = el("button", undefined, "theme-summary");
  summary.type = "button";
  summary.dataset.question = theme.summary.questionId;
  summary.append(
    el("span", leaderText(theme.summary)),
    el(
      "small",
      `有效选择 ${number(theme.summary.valid)} 人 · ${theme.summary.note} · 查看原题 ↗`,
    ),
  );
  summary.addEventListener("click", () =>
    openQuestion(theme.summary.questionId),
  );
  card.append(summary);
  const metrics = el("div", undefined, "theme-metrics");
  for (const metric of theme.metrics) {
    const button = el("button", undefined, "theme-metric");
    button.type = "button";
    button.dataset.question = metric.questionId;
    const row = el("span", undefined, "metric-heading");
    row.append(el("span", metric.label), el("strong", percent(metric.percent)));
    button.append(row);
    if (metric.kind === "leaders")
      button.append(
        el(
          "span",
          metric.choices.length
            ? metric.choices.map((choice) => choice.label).join(" / ")
            : "暂无有效选择",
          "metric-choice",
        ),
      );
    button.append(el("small", sourceText(metric) + " ↗"));
    button.addEventListener("click", () => openQuestion(metric.questionId));
    metrics.append(button);
  }
  card.append(metrics, el("p", theme.note, "theme-note"));
  return card;
}
function openCollectionDay(day) {
  const params = new URLSearchParams(applied);
  params.set("start", day);
  params.set("end", day);
  for (const key of ["eligibility", "route", "study", "gender", "start", "end"])
    $(key).value = params.get(key) || "";
  $("more-filters").open = true;
  void load(params, 1);
  switchTab("records");
}
function svgNode(tag, attrs, text) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs))
    node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}
function cumulativeChart(days) {
  const maximum = Math.max(1, ...days.map((day) => day.cumulative));
  const svg = svgNode("svg", {
    viewBox: "0 0 600 210",
    role: "img",
    "aria-label": `${days[0].day} 至 ${days.at(-1).day}，累计回收 ${days.at(-1).cumulative} 份；每日数值见下方明细表`,
  });
  for (const value of [...new Set([0, Math.round(maximum / 2), maximum])]) {
    const y = 171 - (value / maximum) * 140;
    svg.append(
      svgNode("line", {
        x1: 44,
        x2: 582,
        y1: y,
        y2: y,
        class: "collection-gridline",
      }),
      svgNode("text", { x: 34, y: y + 4, "text-anchor": "end" }, number(value)),
    );
  }
  const points = days.map((day, index) => ({
    x: days.length === 1 ? 313 : 44 + (index / (days.length - 1)) * 538,
    y: 171 - (day.cumulative / maximum) * 140,
  }));
  const path = points
    .map((point, index) => `${index ? "L" : "M"}${point.x},${point.y}`)
    .join(" ");
  if (days.length > 1)
    svg.append(
      svgNode("path", {
        d: `${path} L${points.at(-1).x},171 L${points[0].x},171 Z`,
        class: "cumulative-area",
      }),
    );
  svg.append(svgNode("path", { d: path, class: "cumulative-line" }));
  for (const [index, point] of points.entries()) {
    if (index === 0 || index === points.length - 1 || days[index].count)
      svg.append(
        svgNode("circle", {
          cx: point.x,
          cy: point.y,
          r: 3,
          class: "cumulative-point",
        }),
      );
  }
  for (const index of [
    ...new Set([0, Math.floor((days.length - 1) / 2), days.length - 1]),
  ])
    svg.append(
      svgNode(
        "text",
        {
          x: points[index].x,
          y: 199,
          "text-anchor":
            index === 0
              ? "start"
              : index === days.length - 1
                ? "end"
                : "middle",
        },
        days[index].day.slice(5).replace("-", "/"),
      ),
    );
  return svg;
}
function renderCollection(body) {
  body.replaceChildren();
  const days = summaryData.collection.days.slice(-collectionDays);
  if (!days.length) {
    body.append(el("p", "当前筛选范围没有可展示的回收日期。", "muted"));
    return;
  }
  const added = days.reduce((sum, day) => sum + day.count, 0),
    peak = Math.max(...days.map((day) => day.count));
  const opening = days[0].cumulative - days[0].count;
  body.append(
    el(
      "p",
      `${days[0].day} 至 ${days.at(-1).day} · 北京时间`,
      "collection-range",
    ),
  );
  const metrics = el("div", undefined, "collection-metrics");
  for (const [label, value, unit] of [
    ["本段新增", added, "份"],
    ["截至末日累计", days.at(-1).cumulative, "份"],
    ["日最高回收", peak, "份 / 日"],
  ]) {
    const item = el("div");
    item.append(
      el("span", label),
      el("strong", number(value)),
      el("small", unit),
    );
    metrics.append(item);
  }
  body.append(metrics);
  const plots = el("div", undefined, "collection-plots"),
    daily = el("section", undefined, "collection-chart");
  daily.append(
    el("h3", "每日新增"),
    el(
      "p",
      classroomBase ? "点击柱形查看当日实收记录" : "点击柱形可查看当日记录",
      "muted",
    ),
  );
  const chart = el(
    "div",
    undefined,
    "trend daily-trend" + (days.length > 14 ? " dense-trend" : ""),
  );
  for (const [index, day] of days.entries()) {
    const button = el("button", undefined, "trend-day");
    button.type = "button";
    button.dataset.day = day.day;
    button.setAttribute(
      "aria-label",
      `${day.day}，新增 ${day.count} 份，累计 ${day.cumulative} 份，查看当日记录`,
    );
    button.title = `${day.day} · 新增 ${day.count} 份 · 累计 ${day.cumulative} 份`;
    button.append(
      el("span", day.count ? number(day.count) : "", "trend-count"),
    );
    const track = el("span", undefined, "trend-track"),
      fill = el("span", undefined, "trend-column");
    fill.style.height = `${peak ? (day.count / peak) * 100 : 0}%`;
    track.append(fill);
    button.append(track);
    const label = el("span", day.day.slice(5).replace("-", "/"), "trend-label");
    if (index !== days.length - 1 && index % Math.ceil(days.length / 6))
      label.classList.add("unlabelled-day");
    button.append(label);
    button.addEventListener("click", () => openCollectionDay(day.day));
    chart.append(button);
  }
  daily.append(chart);
  const cumulative = el("section", undefined, "collection-chart");
  cumulative.append(
    el("h3", "累计回收"),
    el("p", "当前筛选范围内，截至当日的全部答卷", "muted"),
    cumulativeChart(days),
  );
  plots.append(daily, cumulative);
  body.append(plots);
  body.append(
    el(
      "p",
      (added ? "" : "本段时间没有新增答卷。") +
        (opening
          ? `展示窗口前已回收 ${number(opening)} 份，计入累计。`
          : "累计按当前筛选范围计算。") +
        "趋势记录答卷的回收过程。",
      "collection-note",
    ),
  );
  const details = el("details", undefined, "collection-details");
  details.append(el("summary", "查看每日回收明细"));
  const scroll = el("div", undefined, "table-scroll"),
    table = el("table"),
    head = el("thead"),
    headRow = el("tr");
  for (const label of ["日期", "新增答卷", "累计回收"]) {
    const th = el("th", label);
    th.scope = "col";
    headRow.append(th);
  }
  head.append(headRow);
  table.append(head);
  const tbody = el("tbody");
  for (const day of days) {
    const row = el("tr"),
      date = el("td"),
      button = el("button", day.day + " ↗", "quiet");
    button.type = "button";
    button.addEventListener("click", () => openCollectionDay(day.day));
    date.append(button);
    row.append(
      date,
      el("td", `${number(day.count)} 份`),
      el("td", `${number(day.cumulative)} 份`),
    );
    tbody.append(row);
  }
  table.append(tbody);
  scroll.append(table);
  details.append(scroll);
  body.append(details);
}
function collectionCard() {
  const card = el("section", undefined, "panel collection-card"),
    heading = el("div", undefined, "section-heading");
  const title = el("div");
  title.append(
    el("h2", classroomBase ? "回收趋势 · 演示折算" : "回收趋势"),
    el("p", "查看新增与累计答卷，了解调查的回收进度。", "muted"),
  );
  const label = el("label", "展示时段"),
    select = el("select");
  select.id = "collection-period";
  for (const days of [7, 14, 30]) {
    const option = el("option", `截至末日最近 ${days} 天`);
    option.value = days;
    select.append(option);
  }
  select.value = collectionDays;
  label.append(select);
  heading.append(title, label);
  card.append(heading);
  const body = el("div", undefined, "collection-body");
  card.append(body);
  renderCollection(body);
  select.addEventListener("change", () => {
    collectionDays = Number(select.value);
    renderCollection(body);
  });
  return card;
}
const topics = [
  {
    id: "profile",
    title: "样本画像",
    ids: ["D01", "D02", "D03", "D04"],
    pair: "D03-U01",
  },
  {
    id: "intention",
    title: "婚恋与生育意愿",
    ids: ["C01", "U01", "U02", "R01"],
    pair: "U01-R01",
  },
  {
    id: "behavior",
    title: "恋爱行为与关系状态",
    ids: ["A01", "A03", "B01", "M01", "B03"],
    pair: "C01-A01",
  },
  {
    id: "reality",
    title: "现实压力与婚恋决策",
    ids: ["F01", "F02", "F03", "M07", "V01", "V02"],
    pair: "F01-U01",
  },
  {
    id: "support",
    title: "婚恋价值观与支持需求",
    ids: ["H01", "H02", "R02", "R03", "V04", "V05"],
  },
  { id: "quality", title: "回收与数据质量" },
];
let activeTopic = topics[0];
const scenarios = new Map();
const question = (id) => summaryData.questionStats.find((q) => q.id === id);
const pairKey = (pair) => pair.x + "-" + pair.y;

function overviewMetric(topic) {
  const { total, quality, themes } = summaryData;
  const share = (label, id, value) => {
    const q = question(id);
    const item = q.variants[0].counts.find((c) => c.value === value);
    return [label, percent(item.percent), item.count, q.valid];
  };
  switch (topic.id) {
    case "profile":
      return [classroomBase ? "折算样本" : "当前样本", number(total) + " 份"];
    case "intention":
      return share("愿意未来结婚", "U01", "yes");
    case "behavior":
      return share("近三个月主动尝试恋爱", "A01", "yes");
    case "reality":
      return share("看重经济、居住与工作", "F02", "practical");
    case "support": {
      const item = themes.find((t) => t.id === "support").metrics[0];
      return ["有支持需求", percent(item.percent), item.count, item.valid];
    }
    case "quality":
      return [
        "六题均有有效选择",
        percent(quality.core.percent),
        quality.core.valid,
        quality.core.eligible,
      ];
  }
}

function topicQuestion(id) {
  const q = question(id);
  const container = el("div", undefined, "topic-question");
  function draw() {
    const v =
      q.variants.find((v) => v.variant === scenarios.get(id)) || q.variants[0];
    const card = questionCard(q, v);
    const button = el("button", "逐题查看 ↗", "quiet");
    button.addEventListener("click", () => openQuestion(id, v.variant));
    card.querySelector(".chart-head").append(button);
    if (q.hasVariants) {
      const label = el("label", "题目情景");
      const select = el("select");
      for (const item of q.variants)
        select.add(new Option(item.label, item.variant));
      select.value = v.variant;
      select.addEventListener("change", () => {
        scenarios.set(id, select.value);
        draw();
        container.querySelector("select").focus({ preventScroll: true });
      });
      label.append(select);
      card.querySelector(".chart-head").after(label);
    }
    container.replaceChildren(card);
  }
  draw();
  return container;
}

function scopeNote(scope) {
  return `按分支未展示 ${number(scope.notShown)} 份 · 婚姻状况未明确另列 ${number(scope.scopeExcluded)} 份 · 范围内至少一题无有效选择 ${number(scope.missing)} 份`;
}

function qualityCards(grid) {
  const { core, peak, durations } = summaryData.quality;
  const overview = el("article", undefined, "panel");
  overview.append(
    el("h3", "六道核心题的有效回答"),
    el("strong", percent(core.percent), "record-count"),
    el(
      "p",
      `${number(core.valid)} / ${number(core.eligible)} 份适用答卷在六题均有有效选择。各题仍按自己的有效人数统计。`,
      "muted",
    ),
    el("p", scopeNote(core), "chart-states"),
    el("h3", "单日回收最高占比"),
    el(
      "p",
      `${peak.days.join("、")} ${peak.days.length > 1 ? "各" : ""}回收 ${number(peak.count)} 份，占当前筛选范围的 ${percent(peak.percent)}。最近一次提交于 ${dateTime(summaryData.latestAt)}（北京时间）。`,
      "muted",
    ),
  );
  const times = el("article", undefined, "panel");
  times.append(
    el("h3", "填写用时分布"),
    el(
      "p",
      `中位数 ${duration(summaryData.medianSeconds)} · 有记录 ${number(summaryData.durationCount)} 份 · 未记录有效用时 ${number(summaryData.total - summaryData.durationCount)} 份`,
      "muted",
    ),
  );
  for (const item of durations)
    times.append(bar(item.label, item.count, item.percent, "份"));
  const stats = el("article", undefined, "panel chart-wide");
  stats.append(
    el("h3", "核心题逐题有效率"),
    el(
      "p",
      "各题分母为该题统计范围内的可回答人数。点题目可查看选项和未纳入原因。",
      "muted",
    ),
  );
  for (const id of core.ids) {
    const q = question(id);
    const button = el("button", undefined, "theme-metric");
    button.append(
      bar(
        q.title,
        q.valid,
        classroomBase
          ? q.validRate
          : q.shown
            ? Math.round((q.valid / q.shown) * 1000) / 10
            : null,
      ),
    );
    button.append(
      el(
        "small",
        `可回答 ${number(q.shown)} 人 · 按分支未展示 ${number(q.notShown)} 人 · 婚姻状况未明确另列 ${number(q.scopeExcluded)} 人 ↗`,
      ),
    );
    button.addEventListener("click", () => openQuestion(id));
    stats.append(button);
  }
  const missing = el("article", undefined, "panel chart-wide");
  const choices = summaryData.questionStats.filter((q) => q.type !== "text");
  missing.append(
    el("h3", "选择题作答状态"),
    el(
      "p",
      "下列数字按题次累计，同一人可出现多次。分支未展示与统计范围外的题次单列，开放留言不参与统计。",
      "muted",
    ),
  );
  const list = el("dl", undefined, "status-list");
  for (const key of [...excluded, "notShown", "scopeExcluded"]) {
    const count = choices.reduce(
      (n, q) => n + (q.statuses[key] ?? q[key] ?? 0),
      0,
    );
    const item = el("div");
    item.append(
      el(
        "dt",
        statusNames[key] ||
          (key === "notShown" ? "按分支未展示" : "婚姻状况未明确另列"),
      ),
      el("dd", number(count) + " 次"),
    );
    list.append(item);
  }
  missing.append(list);
  grid.append(overview, times, stats, missing);
}

function renderTopic() {
  const topic = activeTopic;
  for (const button of document.querySelectorAll("[data-topic]"))
    button.setAttribute("aria-pressed", button.dataset.topic === topic.id);
  const body = $("topic-body");
  const header = el("div", undefined, "section-heading topic-title");
  header.append(el("h2", topic.title));
  if (topic.pair) {
    const pair = summaryData.crosses.find((p) => pairKey(p) === topic.pair);
    const jump = el("button", pair.title + " ↗", "secondary");
    jump.addEventListener("click", () => {
      $("cross-select").value = topic.pair;
      renderCross();
      switchTab("cross");
      $("cross-select").focus();
    });
    header.append(jump);
  }
  const grid = el("div", undefined, "topic-grid");
  body.replaceChildren(header, grid);
  if (topic.id === "quality") {
    qualityCards(grid);
    body.append(collectionCard());
    return;
  }
  const theme = summaryData.themes.find((t) => t.id === topic.id);
  if (theme) grid.append(themeCard(theme, topics.indexOf(topic)));
  if (topic.id === "behavior") {
    const pair = summaryData.crosses.find((p) => pairKey(p) === topic.pair);
    const group = pair.groups.find((g) => g.value === "yes");
    const card = el("article", undefined, "panel behavior-card");
    card.append(
      el("h3", "想拥有稳定关系的人，近期有主动尝试吗？"),
      el(
        "p",
        `仅看暂无已确认伴侣、想拥有稳定关系且回答了主动行为题的受访者。两题均有效且符合条件的有 ${number(group.valid)} 人。`,
        "muted",
      ),
    );
    pair.columns.forEach((c, i) =>
      card.append(bar(c.label, group.counts[i].count, group.counts[i].percent)),
    );
    grid.append(card);
  }
  for (const id of topic.ids) grid.append(topicQuestion(id));
}

function renderOverview() {
  const charts = $("overview-charts");
  charts.replaceChildren();
  $("empty-overview").hidden = summaryData.total > 0;
  if (!summaryData.total) return;
  const nav = el("div", undefined, "topic-nav");
  nav.setAttribute("role", "group");
  nav.setAttribute("aria-label", "统计主题");
  topics.forEach((topic, i) => {
    const button = el("button", undefined, "panel topic-button");
    button.dataset.topic = topic.id;
    button.setAttribute("aria-controls", "topic-body");
    const [label, value, count, valid] = overviewMetric(topic);
    const title = el("span", topic.title);
    title.prepend(el("span", "0" + (i + 1), "theme-number"));
    const metric = el("span");
    const caption = el("span", label);
    caption.append(
      el(
        "small",
        valid === undefined
          ? `已确认高校在读 ${number(summaryData.eligible)} 份`
          : valid
            ? `${number(count)} / ${number(valid)} ${topic.id === "quality" ? "份" : "人"}`
            : "暂无适用的有效记录",
      ),
    );
    metric.append(caption);
    metric.append(el("strong", value));
    button.append(title, metric);
    button.addEventListener("click", () => {
      activeTopic = topic;
      renderTopic();
      if ($("topic-body").getBoundingClientRect().top > innerHeight * 0.7)
        $("topic-body").scrollIntoView({ block: "start" });
    });
    nav.append(button);
  });
  const body = el("section");
  body.id = "topic-body";
  charts.append(
    nav,
    el(
      "p",
      "各指标按适用范围内的有效回答计算。主动行为仅询问暂无已确认伴侣者。选择主题查看分布与人数。",
      "muted topic-hint",
    ),
    body,
  );
  renderTopic();
}

function renderCrossOptions() {
  const select = $("cross-select"),
    previous = select.value;
  select.replaceChildren(
    ...summaryData.crosses.map((p) => new Option(p.title, pairKey(p))),
  );
  if (summaryData.crosses.some((p) => pairKey(p) === previous))
    select.value = previous;
  renderCross();
}

function renderCross() {
  if (!summaryData) return;
  const pair = summaryData.crosses.find(
    (p) => pairKey(p) === $("cross-select").value,
  );
  const result = $("cross-result");
  const axes = el("div", undefined, "cross-axes");
  for (const [label, id] of [
    ["行", pair.x],
    ["列", pair.y],
  ]) {
    const button = el(
      "button",
      label + " · " + question(id).title + " ↗",
      "quiet",
    );
    button.addEventListener("click", () => openQuestion(id));
    axes.append(button);
  }
  const notes = [];
  if ([pair.x, pair.y].includes("U01")) notes.push("仅限明确目前非已婚者。");
  if (pair.y === "R01") notes.push("含已有子女者的再生育意愿。");
  if (pair.y === "A01")
    notes.push("仅限暂无已确认伴侣的分支，主动行为指过去三个月内的尝试。");
  if (pair.x === "D03")
    notes.push("保留原题分类，有伴侣者的过往恋爱经历未单独询问。");
  if (pair.x === "F03")
    notes.push("家庭期待为受访者感知的态度，不能据此判断影响程度。");
  result.replaceChildren(
    axes,
    el(
      "p",
      `两题均有效 ${number(pair.valid)} 人 / 适用 ${number(pair.eligible)} 人。${notes.join("")}`,
      "cross-total",
    ),
  );
  if (pair.valid) {
    const scroll = el("div", undefined, "table-scroll");
    scroll.tabIndex = 0;
    scroll.setAttribute("role", "region");
    scroll.setAttribute("aria-label", pair.title);
    scroll.append(distributionTable(pair, "行分组 / 有效人数"));
    result.append(scroll);
  } else result.append(el("p", "当前范围暂无两题均有效的答卷。", "no-values"));
  result.append(el("p", scopeNote(pair), "chart-states"));
}
function renderQuestionOptions() {
  const previous = $("question-select").value,
    sections = new Map();
  $("question-select").replaceChildren();
  for (const q of summaryData.questionStats) {
    if (!sections.has(q.section)) {
      const group = document.createElement("optgroup");
      group.label = q.sectionName;
      sections.set(q.section, group);
    }
    const option = document.createElement("option");
    option.value = q.id;
    option.textContent = q.title;
    sections.get(q.section).append(option);
  }
  for (const [, group] of [...sections].sort((a, b) => a[0] - b[0]))
    $("question-select").append(group);
  $("question-select").value = summaryData.questionStats.some(
    (q) => q.id === previous,
  )
    ? previous
    : "U01";
}
function renderQuestion(keepVariant = false, requestedVariant = "") {
  if (!summaryData) return;
  const select = $("question-select");
  const q = summaryData.questionStats.find((q) => q.id === select.value);
  $("question-position").textContent =
    `第 ${select.selectedIndex + 1} / ${select.options.length} 题 · ${q.sectionName}`;
  $("next-question").disabled =
    select.selectedIndex >= select.options.length - 1;
  $("next-question").title = $("next-question").disabled
    ? "已是最后一题"
    : `下一题：${select.options[select.selectedIndex + 1].textContent}`;
  const previous = keepVariant ? $("variant-select").value : requestedVariant;
  $("variant-select").replaceChildren(
    ...q.variants.map((variant) => {
      const option = el("option", variant.label);
      option.value = variant.variant;
      return option;
    }),
  );
  if (q.variants.some((v) => v.variant === previous))
    $("variant-select").value = previous;
  $("variant-wrap").hidden = !q.hasVariants;
  const variant =
    q.variants.find((v) => v.variant === $("variant-select").value) ||
    q.variants[0];
  $("question-chart").replaceChildren(questionCard(q, variant));
  void renderComparison(q);
}
function distributionTable(data, heading) {
  const table = document.createElement("table"),
    head = document.createElement("thead"),
    headRow = document.createElement("tr");
  for (const label of [heading, ...data.columns.map((c) => c.label)]) {
    const th = el("th", label);
    th.scope = "col";
    headRow.append(th);
  }
  head.append(headRow);
  table.append(head);
  const body = document.createElement("tbody");
  for (const group of data.groups) {
    const row = document.createElement("tr"),
      label = el("th", group.label);
    label.scope = "row";
    label.append(
      el(
        "small",
        classroomBase
          ? `折算 ${number(group.valid)} 人 · 实收 ${number(group.observedValid)} 人`
          : `n = ${number(group.valid)}`,
      ),
    );
    row.append(label);
    for (const count of group.counts) {
      const cell = el("td", percent(count.percent));
      cell.append(el("small", `${number(count.count)} 人`));
      row.append(cell);
    }
    body.append(row);
  }
  table.append(body);

  return table;
}
async function renderComparison(q) {
  const seq = ++comparisonSeq;
  $("comparison-table").replaceChildren();
  $("group-select").disabled = q.hasVariants || q.type === "text";
  if (q.hasVariants || q.type === "text") {
    $("comparison-note").textContent =
      q.type === "text"
        ? "开放题保留原文，不按文字内容推断群体特征。"
        : "这道题含不同情景，请在上方分别查看各情景的原题与分布。";
    return;
  }
  $("comparison-note").textContent = "正在读取分组数据…";
  const params = new URLSearchParams(applied);
  params.set("question", q.id);
  params.set("group", $("group-select").value);
  try {
    const data = await api("/api/admin/comparison?" + params);
    if (seq !== comparisonSeq || !authenticated) return;
    $("comparison-table").replaceChildren(
      distributionTable(
        classroomBase ? projectComparison(data, q) : data,
        "群体 / 有效选择人数",
      ),
    );
    $("comparison-note").textContent =
      "每组按本题有效选择人数计算；无有效选择时显示“—”。" +
      (q.type === "multi" ? "多选比例之和可超过 100%。" : "") +
      (q.nonMarriedOnly ? "仅统计明确目前非已婚者。" : "");
  } catch (error) {
    if (seq === comparisonSeq) $("comparison-note").textContent = error.message;
  }
}
function switchTab(tab) {
  for (const button of document.querySelectorAll("[data-tab]")) {
    const selected = button.dataset.tab === tab;
    button.setAttribute("aria-selected", selected);
    button.tabIndex = selected ? 0 : -1;
    $("panel-" + button.dataset.tab).hidden = !selected;
  }
  renderStats();
}
function renderRecords(list) {
  $("result-count").textContent = `${number(list.total)} 份`;
  $("empty-records").hidden = Boolean(list.items.length);
  $("records").replaceChildren(
    ...list.items.map((record) => {
      const row = document.createElement("tr");
      row.append(
        el("td", dateTime(record.createdAt)),
        el("td", routeNames[record.route] || "未透露"),
        el("td", record.eligibility === "enrolled" ? "高校在读" : "资格未透露"),
        el("td", duration(record.durationSeconds)),
      );
      const cell = document.createElement("td"),
        button = el("button", "查看 ↗", "quiet");
      button.type = "button";
      button.addEventListener("click", () => void detail(record.receipt));
      cell.append(button);
      row.append(cell);
      return row;
    }),
  );
  $("page-label").textContent = `${page} / ${pages}`;
  $("prev").disabled = page <= 1;
  $("next").disabled = page >= pages;
}
async function detail(receipt) {
  try {
    const record = await api(
      "/api/admin/responses/" + encodeURIComponent(receipt),
    );
    if (!authenticated) return;
    $("detail-meta").textContent =
      `${dateTime(record.createdAt)} · ${routeNames[record.route]} · ${record.eligibility === "enrolled" ? "高校在读" : "资格未透露"} · ${record.receipt}`;
    const groups = new Map();
    for (const response of record.responses) {
      if (["not_shown", "routed_not_applicable"].includes(response.status))
        continue;
      if (!groups.has(response.section)) {
        const section = el("details", undefined, "detail-section");
        section.open = response.section === 1;
        section.append(
          el(
            "summary",
            summaryData.questionStats.find((q) => q.id === response.id)
              ?.sectionName || "回答",
          ),
        );
        groups.set(response.section, section);
      }
      const item = el("article", undefined, "detail-answer");
      item.append(
        el("h3", response.title),
        el("p", response.label || statusNames[response.status] || "未作答"),
      );
      item.append(
        el("p", statusNames[response.status] || response.status, "muted"),
      );
      groups.get(response.section).append(item);
    }
    $("detail-body").replaceChildren(
      ...[...groups].sort((a, b) => a[0] - b[0]).map(([, group]) => group),
    );
    $("detail").showModal();
  } catch (error) {
    $("dashboard-error").textContent = error.message;
  }
}

$("auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("auth-error").textContent = "";
  const password = $("password").value;
  if (setup && password !== $("confirm").value) {
    $("auth-error").textContent = "两次输入的密码不同。";
    return;
  }
  $("auth-submit").disabled = true;
  try {
    if (setup)
      await api("/api/admin/setup", {
        method: "POST",
        body: JSON.stringify({ password }),
      });
    await api("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({ password }),
    });
    $("password").value = "";
    $("confirm").value = "";
    await session();
  } catch (error) {
    $("auth-error").textContent = error.message;
  } finally {
    $("auth-submit").disabled = false;
  }
});
async function loadInternational() {
  if (!authenticated || !$("international").open) return;
  const status = $("international-count");
  status.textContent = "正在读取国际版答卷…";
  $("international-refresh").disabled = true;
  try {
    const { total, enrolled } = await api("/api/admin/international");
    if (authenticated)
      status.textContent = `实收 ${number(total)} 份，其中确认高校在读 ${number(enrolled)} 份，在读资格未透露 ${number(total - enrolled)} 份。`;
  } catch (error) {
    if (authenticated) status.textContent = error.message;
  } finally {
    $("international-refresh").disabled = false;
  }
}
$("international").addEventListener("toggle", loadInternational);
$("international-refresh").addEventListener("click", loadInternational);
$("logout").addEventListener("click", async () => {
  try {
    await api("/api/admin/logout", { method: "POST", body: "{}" });
    showLogin();
    await session();
  } catch (error) {
    $("dashboard-error").textContent = error.message;
  }
});
$("filters").addEventListener("submit", (event) => {
  event.preventDefault();
  void load(formParams(), 1);
});
$("classroom").addEventListener("change", (event) => {
  event.stopPropagation();
  void load(applied, page, event.target.checked);
});
$("filters").addEventListener("change", () => {
  $("filter-caption").textContent =
    "筛选条件已更改，点击“应用筛选”后更新图表。";
});
$("reset").addEventListener("click", () => {
  HTMLFormElement.prototype.reset.call($("filters"));
  void load(formParams(), 1, false);
});
$("refresh").addEventListener("click", () => void load());
$("prev").addEventListener("click", () => {
  if (page > 1) void load(applied, page - 1);
});
$("next").addEventListener("click", () => {
  if (page < pages) void load(applied, page + 1);
});
$("cross-select").addEventListener("change", renderCross);
$("question-select").addEventListener("change", () => renderQuestion());
$("next-question").addEventListener("click", () => {
  if (!summaryData || $("next-question").disabled) return;
  $("question-select").selectedIndex++;
  renderQuestion();
});
$("variant-select").addEventListener("change", () => renderQuestion(true));
$("group-select").addEventListener("change", () => {
  if (summaryData)
    void renderComparison(
      summaryData.questionStats.find(
        (q) => q.id === $("question-select").value,
      ),
    );
});
for (const button of document.querySelectorAll("[data-tab]")) {
  button.addEventListener("click", () => switchTab(button.dataset.tab));
  button.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const buttons = [...document.querySelectorAll("[data-tab]")],
      index = buttons.indexOf(button);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? buttons.length - 1
          : (index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) %
            buttons.length;
    switchTab(buttons[next].dataset.tab);
    buttons[next].focus();
  });
}
for (const format of ["csv", "json"])
  $("export-" + format).addEventListener("click", () => {
    if (!summaryData || !authenticated) return;
    const params = new URLSearchParams(applied);
    params.set("format", format);
    const link = document.createElement("a");
    link.href = "/api/admin/export?" + params;
    link.download = "";
    document.body.append(link);
    link.click();
    link.remove();
  });
$("close-detail").addEventListener("click", () => $("detail").close());
enableExports(false);
void session();
