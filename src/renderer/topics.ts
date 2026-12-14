// Topics tab: the week-by-week topics from the syllabus, and which ones you've studied.
// A topic is studied when you tick it, or when you've asked Bella about it (until you untick it).
import { state } from "./state.js";
import { $, cleanError, el, toast } from "./ui.js";
import { questionBox } from "./chat.js";

const list = $("topic-list");
const summary = $("topic-summary");

const isStudied = (t: BellaTopic) => t.manual ?? t.asked ?? false;

export async function loadTopics() {
  const course = state.course;
  if (!course) return;
  const data = await window.bella.topics.load(course);
  if (course !== state.course) return;
  state.topics = data;
  renderTopics();
}

function renderTopics() {
  list.innerHTML = "";
  summary.innerHTML = "";
  const data = state.topics;
  if (!data) return;
  const topics = data.topics;
  const done = topics.filter(isStudied).length;

  // Progress and the syllabus button.
  const head = el("div", "topic-head");
  head.appendChild(el("div", "topic-count", topics.length ? `${done} of ${topics.length} studied` : "Topics"));
  if (data.syllabus) {
    const fill = el("button", "text-btn", topics.length ? "Refresh" : "Read from syllabus");
    fill.title = `Read the schedule of topics from ${data.syllabus}`;
    fill.addEventListener("click", () => void fillTopics(fill));
    head.appendChild(fill);
  }
  summary.appendChild(head);
  if (topics.length) {
    const bar = el("div", "topic-bar");
    const inner = el("div", "topic-bar-fill");
    inner.style.width = `${Math.round((done / topics.length) * 100)}%`;
    bar.appendChild(inner);
    summary.appendChild(bar);
  }
  summary.appendChild(el("div", "topic-error form-error hidden"));

  if (!topics.length) {
    list.appendChild(
      el(
        "div",
        "empty",
        data.syllabus
          ? "Bella reads the weekly topics from your syllabus. Press Read from syllabus if they don't show up in a moment."
          : "Mark a syllabus in Files and Bella will list its weekly topics here."
      )
    );
    return;
  }
  for (const t of topics) list.appendChild(topicRow(t));
}

function topicRow(t: BellaTopic) {
  const studied = isStudied(t);
  const row = el("div", `topic-row${studied ? " studied" : ""}`);

  const check = el("button", "topic-check");
  check.setAttribute("aria-pressed", String(studied));
  check.setAttribute("aria-label", `${studied ? "Untick" : "Tick"} ${t.title}`);
  check.title = studied ? "Mark as not studied yet" : "Mark as studied";
  check.addEventListener("click", () => void setStudied(t, !studied));

  const body = el("div", "topic-body");
  body.append(el("div", "topic-label", t.label), el("div", "topic-title", t.title));
  if (studied && t.manual === undefined) body.appendChild(el("div", "topic-hint", "You asked Bella about this"));

  const quiz = el("button", "topic-quiz", "Quiz me");
  quiz.title = "Put a quiz request in the chat box";
  quiz.addEventListener("click", () => {
    questionBox.value = `Quiz me on ${t.title} (${t.label}): 5 short questions, one at a time.`;
    questionBox.focus();
  });

  row.append(check, body, quiz);
  return row;
}

async function setStudied(t: BellaTopic, studied: boolean) {
  const course = state.course;
  if (!course) return;
  const before = state.topics?.topics.filter(isStudied).length ?? 0;
  const saved = await window.bella.topics.set(course, t.id, studied);
  if (course !== state.course || !state.topics) return;
  state.topics = { ...saved, syllabus: state.topics.syllabus };
  renderTopics();
  const after = saved.topics.filter(isStudied).length;
  if (after > before && after === saved.topics.length) toast("Every topic studied. You're ready!");
}

async function fillTopics(btn: HTMLButtonElement) {
  const course = state.course;
  if (!course) return;
  btn.disabled = true;
  btn.textContent = "Reading…";
  const result = await window.bella.topics.fill(course);
  if (course !== state.course) return;
  if (result.ok && result.topics && state.topics) {
    state.topics = { ...result.topics, syllabus: state.topics.syllabus };
    renderTopics();
    toast(`Found ${result.topics.topics.length} topics in the syllabus`);
  } else {
    renderTopics();
    const err = summary.querySelector(".topic-error");
    if (err) {
      err.textContent = cleanError(result.error ?? "Something went wrong.");
      err.classList.remove("hidden");
    }
  }
}
