import {
  VERSION,
  SECTIONS,
  IDS,
  pathFor,
  question,
  selectAnswer,
} from "./core.mjs";
const $ = (id) => document.getElementById(id);
const escape = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const key = "xindong:" + VERSION + ":draft";
let lang =
  new URL(location.href).searchParams.get("lang") === "zh" ? "zh" : "en";
const t = (en, zh) => (lang === "zh" ? zh : en);
const empty = () => ({
  answers: {},
  skipped: [],
  startedAt: 0,
  current: "D02",
  pending: null,
});
let state = empty(),
  view = "home",
  editing = false,
  sending = false,
  receipt = "";
try {
  const saved = JSON.parse(sessionStorage.getItem(key));
  if (
    saved?.startedAt &&
    saved.answers &&
    Array.isArray(saved.skipped) &&
    IDS.includes(saved.current)
  )
    state = saved;
} catch {
  /* Storage may be disabled. */
}
function save() {
  try {
    if (state.startedAt) sessionStorage.setItem(key, JSON.stringify(state));
    else sessionStorage.removeItem(key);
  } catch {
    /* Keep this tab's in-memory state. */
  }
}
const skipped = (id) => state.skipped.includes(id);
const sections = () =>
  t(
    [
      "Your background",
      "About you",
      "Relationships",
      "Practical choices",
      "Life together",
    ],
    ["成长与学习", "关于你", "此刻的想法", "现实与期待", "共同生活"],
  );
const pages = () => {
  const path = pathFor(state.answers);
  return SECTIONS.flatMap((ids, section) => {
    const visible = ids.filter((id) => path.includes(id));
    if (section < 2) return [{ section, ids: visible }];
    return visible.map((id) => ({ section, ids: [id] }));
  });
};
const findPage = () => pages().findIndex((p) => p.ids.includes(state.current));
const button = (action, label, style = "text-button") =>
  `<button class="${style}" data-action="${action}">${label}</button>`;

function privacy() {
  $("privacy").innerHTML =
    `<div class="dialog-top"><span class="eyebrow">${t("About the study", "关于本次调查")}</span>
    <button class="icon-button" data-action="close" aria-label="${t("Close", "关闭")}">×</button></div>
    <h2 id="privacy-title">${t("Your privacy", "隐私说明")}</h2>
    <p>${t("This student research project explores relationships and marriage across different backgrounds. We invite students currently enrolled in higher education, wherever they study.", "本课程调研面向各国及地区的高校在读学生，了解不同成长背景下的亲密关系与婚姻意愿。")}</p>
    <p>${t("We do not ask for your name, student ID or contact details. Please leave out anything that could identify you or another person. Only authorised researchers can see individual responses. Class presentations will use grouped results.", "不要求填写姓名、学号或联系方式。请勿在留言中填写能识别自己或他人的信息。单份回答仅向授权研究者开放，课堂展示使用汇总结果。")}</p>
    <p>${t("We save your answers under a random ID with the submission time, time spent and language used at submission. Your draft stays in this tab until you clear it, close the tab or submit successfully.", "回答以随机编号保存，同时记录提交时间、作答用时和提交时使用的语言。草稿仅暂存在当前标签页，清除草稿、关闭标签页或提交成功后清除。")}</p>
    <p class="dialog-note">${t("Taking part is voluntary. You may skip any question or leave before submitting. Starting the survey means you agree to take part.", "自愿参与，任何问题都可以跳过。提交前可以随时退出。点击开始作答即表示你同意参与本次调查。")}</p>
    ${button("close", t("Got it", "我知道了"), "primary")}`;
  $("privacy").showModal();
}

function home() {
  return `<section class="hero">
    <div class="hero-copy">
      <span class="eyebrow"><i></i>${t("Global student survey", "大学生婚恋意愿调查 · 国际版")}</span>
      <h1>${t("Love <em>&amp;</em><br>marriage", "心动之间<span class='title-dot'>。</span>")}</h1>
      <p class="hero-tagline">${t("What does a future together look like to you?", "两个人的未来，<br>你怎么想？")}</p>
      <div class="hero-meta"><span class="privacy-dot"></span>${t("Anonymous", "匿名作答")}<span class="meta-divider">/</span>${t("3–5 minutes", "约 3–5 分钟")}</div>
      ${button("start", (state.startedAt ? t("Continue", "继续作答") : t("Start survey", "开始作答")) + " <span>↗</span>", "primary start-button")}
      ${state.startedAt ? button("clear", t("Clear draft", "清除草稿"), "text-button clear-draft") : ""}
      <p class="hero-fine">${t("For university and college students worldwide. By starting, you agree to take part in this class study. You can skip any question.", "面向世界各地的高校在读学生。点击开始即表示自愿参与本次课程调研，每题均可跳过。")}</p>
    </div>
    <div class="hero-visual">
      <div class="picture-mat"><img src="/assets/campus-watercolor-v3.png" alt="" width="1536" height="1024" fetchpriority="high"></div>
      <span class="art-star star-one" aria-hidden="true">✳</span><span class="art-star star-two" aria-hidden="true">✦</span>
      <span class="art-caption">${t("Every voice deserves to be heard.", "每一种选择，都值得被听见。")}</span>
      <svg class="paper-plane" viewBox="0 0 110 95" aria-hidden="true"><path d="M8 26 101 5 64 75 49 42Z M49 42 101 5M49 42 39 70 64 75M39 70 46 59"/><path class="dashed" d="M39 70C14 107-9 65 16 59"/></svg>
    </div>
  </section>
  <div class="privacy-strip"><span class="lock-icon" aria-hidden="true">♡</span><p>${t("Only authorised researchers can see individual answers.", "单份回答仅向授权研究者开放。")}</p>${button("privacy", t("Privacy details ↗", "隐私说明 ↗"))}</div>`;
}

function field(id) {
  const q = question(id, lang);
  const value = skipped(id) ? "skip" : state.answers[id]?.values[0] || "";
  const choices = [
    { value: "", label: t("Select an option", "请选择") },
    { value: "skip", label: t("Skip this question", "跳过本题") },
    ...q.options,
  ];
  const chosen = choices.find((o) => o.value === value) ?? choices[0];
  return `<label>${q.title}<span class="picker">
    <span class="selection" aria-hidden="true">${escape(chosen.label)}</span>
    <select id="field-${id}" data-id="${id}">${choices
      .map(
        (o) =>
          `<option value="${o.value}" ${o.value === value ? "selected" : ""}>${escape(o.label)}</option>`,
      )
      .join("")}</select></span></label>`;
}
function options(q) {
  const chosen = state.answers[q.id]?.values || [];
  const multi = q.type === "multi";
  const special = (o) => o.exclusive || o.status;
  const row = (
    o,
  ) => `<label class="option${chosen.includes(o.value) ? " selected" : ""}">
    <input type="${multi ? "checkbox" : "radio"}" name="${q.id}" value="${o.value}" ${chosen.includes(o.value) ? "checked" : ""}>
    <span class="option-marker" aria-hidden="true"></span><span class="option-label">${escape(o.label)}</span></label>`;
  const group = (items, style) =>
    items.length
      ? `<div class="${style} ${multi ? "multiple" : ""}" role="group" aria-labelledby="question-title">${items.map(row).join("")}</div>`
      : "";
  return (
    group(
      q.options.filter((o) => !special(o)),
      "options",
    ) + group(q.options.filter(special), "special-options")
  );
}
function single(id) {
  const q = question(id, lang);
  const text = state.answers[id]?.text || "";
  const type =
    q.type === "multi"
      ? t("Choose up to two", "最多选两项")
      : q.type === "text"
        ? t("Optional", "选填")
        : t("Choose one", "单选");
  return `<span class="question-kind">${type}</span>
    <h1 id="question-title" class="question-title" tabindex="-1">${q.title}</h1>
    ${q.hint ? `<p class="question-hint">${q.hint}</p>` : ""}
    ${
      q.type === "text"
        ? `<textarea id="comment" maxlength="${q.maxLength}" class="response-text" aria-labelledby="question-title" placeholder="${t("Share a thought in your own words", "写下你的想法")}">${escape(text)}</textarea>
    <p class="text-count"><span id="count">${text.length}</span> / ${q.maxLength}</p>`
        : options(q)
    }`;
}
function survey() {
  const index = findPage(),
    steps = pages(),
    { section, ids } = steps[index];
  const labels = sections();
  const next =
    editing || index === steps.length - 1
      ? t("Review", "检查回答")
      : t("Next", "下一步");
  return `<aside class="survey-aside">
    ${button("home", t("← Back to start", "← 返回首页"))}
    <div class="aside-intro"><span class="eyebrow">${t("Love &amp; marriage", "心动之间 · 国际版")}</span>
      <h2>${t("Take your time.", "慢慢想，<br>按你的节奏来。")}</h2>
      <p>${t("There are no right answers. Skip any question you’d rather leave blank.", "没有标准答案，任何问题都可以跳过。")}</p></div>
    <ol class="section-list">${labels.map((label, i) => `<li ${i === section ? 'class="current" aria-current="step"' : i < section ? 'class="complete"' : ""}><span>0${i + 1}</span>${label}</li>`).join("")}</ol>
    <div class="aside-flower" aria-hidden="true">✳ <span>✦</span></div>
  </aside>
  <div class="survey-main">
    <div class="progress-head"><span id="section-name">${labels[section]}</span><span>${index + 1} / ${steps.length}</span></div>
    <div class="progress-track" role="progressbar" aria-label="${t("Progress", "进度")}" aria-valuenow="${index + 1}" aria-valuemin="0" aria-valuemax="${steps.length}"><div style="width:${(100 * (index + 1)) / steps.length}%"></div></div>
    <section id="question-panel">
    ${
      section < 2
        ? `<h1 class="question-title" id="question-title" tabindex="-1">${section === 0 ? t("Where did you grow up and study?", "你的成长与学习经历") : t("A little about you", "你的基本情况")}</h1>
      <p class="question-hint">${t("You can leave any field blank.", "任何一项都可以留空。")}</p>
      <div class="fields">${ids.map(field).join("")}</div>`
        : single(ids[0])
    }
    <p class="feedback" role="status" id="feedback"></p></section>
    <div class="question-navigation">
      ${index > 0 && !editing ? button("back", t("← Back", "← 上一步")) : ""}
      ${section >= 2 ? button("skip", t("Skip", "跳过"), "text-button skip") : ""}
      ${button("next", next + " <span>→</span>", "primary")}
    </div>
  </div>`;
}
function answerText(id) {
  const answer = state.answers[id];
  if (skipped(id)) return t("Skipped", "已跳过");
  if (!answer) return t("No answer", "未作答");
  const q = question(id, lang);
  return (
    answer.text ||
    answer.values
      .map((v) => q.options.find((o) => o.value === v)?.label)
      .join(t(", ", "；"))
  );
}
function review() {
  const locked = !!state.pending;
  const message = locked
    ? t(
        "We couldn’t confirm your submission. Retry to check it without sending a duplicate.",
        "尚未确认提交结果。可安全重试，同一份回答不会重复记录。",
      )
    : t(
        "Check your answers or leave questions blank. Only authorised researchers will see your responses.",
        "你可以修改回答或保留空白。单份回答仅向授权研究者开放。",
      );
  return `<span class="eyebrow">${t("One last look", "最后，再看一眼")}</span><h1 tabindex="-1">${t("Review your answers", "检查你的回答")}</h1>
    <p class="review-intro">${message}</p>
    ${pathFor(state.answers)
      .map(
        (
          id,
        ) => `<div class="answer-row"><div><h3>${question(id, lang).title}</h3><p>${escape(answerText(id))}</p></div>
      ${locked ? "" : `<button class="text-button edit-answer" data-action="edit" data-id="${id}" aria-label="${t("Edit", "修改")} ${escape(question(id, lang).title)}">${t("Edit", "修改")} ↗</button>`}</div>`,
      )
      .join("")}
    <div class="review-actions">${locked ? "<span></span>" : button("back", t("← Back", "← 返回作答"))}
      ${button("submit", (locked ? t("Retry", "重试提交") : t("Submit anonymously", "匿名提交")) + " ↗", "primary")}</div>
    <p class="submit-error" role="alert" id="failure" hidden></p>`;
}
function ineligible() {
  return `<div class="done-mark">♡</div><h1 tabindex="-1">${t("Thank you for your interest.", "谢谢你的关注。")}</h1>
    <p>${t("This survey is for students currently enrolled in higher education. No answers have been sent.", "这份问卷面向高校在读学生。你的回答尚未提交。")}</p>
    ${button("correct", t("Change level of study", "修改学习阶段"), "primary")}
    ${button("reset", t("Exit and clear draft", "退出并清除草稿"))}`;
}
function done() {
  return `<div class="done-mark">♡</div><h1 tabindex="-1">${t("Thank you for sharing.", "谢谢你的分享。")}</h1>
    <p>${t("Your answers have been received.", "你的回答已收到。")}</p><p>${t("Receipt", "回执编号")}<br>${escape(receipt)}</p>
    ${button("home", t("Back to start", "返回首页"), "primary")}`;
}
function render(next = view, focus = true) {
  view = next;
  document.documentElement.lang = t("en", "zh-CN");
  document.title = t(
    "Love & Marriage · Global Student Survey",
    "心动之间 · 国际版大学生婚恋意愿调查",
  );
  $("foot-title").textContent = t(
    "Love & Marriage · Global student survey",
    "心动之间 · 国际版短问卷",
  );
  $("privacy-link").textContent = t("Privacy", "隐私说明");
  document
    .querySelectorAll(".languages button")
    .forEach((b) =>
      b.setAttribute("aria-pressed", String(b.dataset.action === lang)),
    );
  const main = $("main");
  main.className = {
    home: "home",
    survey: "survey-layout",
    review: "review-page",
    done: "done-page",
    ineligible: "done-page",
  }[view];
  main.innerHTML = { home, survey, review, done, ineligible }[view]();
  if (focus) {
    window.scrollTo(0, 0);
    (main.querySelector("h1[tabindex]") || main).focus({ preventScroll: true });
  }
}
function record(id, answer, skip = false) {
  state.skipped = state.skipped.filter((q) => q !== id);
  if (skip) state.skipped.push(id);
  if (answer) state.answers[id] = answer;
  else delete state.answers[id];
  if (id === "D04") {
    const path = pathFor(state.answers);
    for (const key of Object.keys(state.answers))
      if (!path.includes(key)) delete state.answers[key];
    state.skipped = state.skipped.filter((q) => path.includes(q));
  }
  save();
}
function step(index) {
  const p = pages()[index];
  if (!p) {
    editing = false;
    render("review");
    return;
  }
  state.current = p.ids[0];
  save();
  render("survey");
}
function reset() {
  state = empty();
  editing = false;
  receipt = "";
  save();
  render("home");
}
function errorMessage(message) {
  const box = $("failure");
  box.textContent = message;
  box.hidden = false;
  box.scrollIntoView({ block: "nearest" });
}
function newSubmissionId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}
async function submit() {
  if (sending) return;
  if (!Object.keys(state.answers).length)
    return errorMessage(
      t(
        "There are no answers to send. Edit any question to answer it.",
        "目前没有可提交的回答，请选择任一题修改后再提交。",
      ),
    );
  state.pending ??= {
    surveyVersion: VERSION,
    submissionId: newSubmissionId(),
    language: lang,
    durationSeconds: Math.max(
      0,
      Math.min(86400, Math.round((Date.now() - state.startedAt) / 1000)),
    ),
    consent: true,
    answers: state.answers,
    skipped: state.skipped,
  };
  save();
  sending = true;
  document.querySelectorAll("button").forEach((b) => (b.disabled = true));
  $("failure").hidden = true;
  document.querySelector('[data-action="submit"]').textContent = t(
    "Sending…",
    "提交中…",
  );
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch("/api/international/submissions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state.pending),
      signal: controller.signal,
    });
    if ([400, 403, 409, 429].includes(response.status)) {
      state.pending = null;
      save();
      render("review", false);
      return errorMessage(
        response.status === 429
          ? t(
              "Too many submissions. Please try again later.",
              "提交过于频繁，请稍后再试。",
            )
          : t(
              "We couldn’t save your answers. Check them and try again.",
              "提交未成功，请检查回答后重试。",
            ),
      );
    }
    if (!response.ok) throw Error();
    const result = await response.json();
    if (!result.receipt) throw Error();
    receipt = result.receipt;
    state = empty();
    save();
    render("done");
  } catch {
    render("review", false);
    errorMessage(
      t(
        "Check your connection and retry. Your answers are still here.",
        "请检查网络后重试。你的回答已保留。",
      ),
    );
  } finally {
    clearTimeout(timer);
    sending = false;
    document.querySelectorAll("button").forEach((b) => (b.disabled = false));
  }
}

$("main").addEventListener("change", (event) => {
  const field = event.target;
  if (field.matches("select")) {
    const v = field.value;
    field.previousElementSibling.textContent =
      field.selectedOptions[0].textContent;
    record(
      field.dataset.id,
      v && v !== "skip" ? { values: [v] } : null,
      v === "skip",
    );
  } else if (field.matches("input")) {
    const q = question(field.name, lang);
    const { values, limit } = selectAnswer(
      q,
      state.answers[q.id]?.values,
      field.value,
    );
    record(q.id, values.length ? { values } : null);
    $("feedback").textContent = limit
      ? t(
          "Choose up to two. Deselect one to change your choices.",
          "最多选择两项，请先取消一项。",
        )
      : "";
    document.querySelectorAll("#question-panel input").forEach((input) => {
      input.checked = values.includes(input.value);
      input.closest("label").classList.toggle("selected", input.checked);
    });
  }
});
$("main").addEventListener("input", (event) => {
  if (event.target.id !== "comment") return;
  const text = event.target.value;
  record("O01", text.trim() ? { values: ["write"], text } : null);
  $("count").textContent = text.length;
});
document.addEventListener("click", (event) => {
  const target = event.target.closest("[data-action]");
  if (!target) return;
  event.preventDefault();
  if (sending) return;
  const action = target.dataset.action;
  switch (action) {
    case "zh":
    case "en": {
      lang = action;
      const url = new URL(location.href);
      url.searchParams.set("lang", lang);
      history.replaceState(null, "", url);
      render(view, false);
      break;
    }
    case "privacy":
      privacy();
      break;
    case "close":
      $("privacy").close();
      break;
    case "home":
      editing = false;
      render("home");
      break;
    case "clear":
      if (
        confirm(
          t(
            "Clear all answers saved in this tab?",
            "清除本标签页中保存的全部回答？",
          ),
        )
      )
        reset();
      break;
    case "reset":
      reset();
      break;
    case "start":
      state.startedAt ||= Date.now();
      save();
      if (state.pending) render("review");
      else step(Math.max(0, findPage()));
      break;
    case "correct":
      step(0);
      break;
    case "edit":
      editing = true;
      step(pages().findIndex((p) => p.ids.includes(target.dataset.id)));
      break;
    case "back":
      step(view === "review" ? pages().length - 1 : findPage() - 1);
      break;
    case "next":
    case "skip":
      if (state.answers.D02?.values[0] === "not_enrolled") {
        render("ineligible");
        break;
      }
      if (action === "skip") record(state.current, null, true);
      step(editing ? pages().length : findPage() + 1);
      break;
    case "submit":
      submit();
      break;
  }
});
render("home", false);
