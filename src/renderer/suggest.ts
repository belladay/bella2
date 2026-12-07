// Syllabus marking and Suggest tasks.
import { state } from "./state.js";
import { $, el } from "./ui.js";
import { renderFiles } from "./files.js";
import { loadHomework } from "./homework.js";

export async function loadCourseInfo() {
  if (!state.course) return;
  const course = state.course;
  const info = await window.bella.courseInfo(course);
  if (course !== state.course) return;
  state.syllabus = info.syllabus;
  state.syllabusGuessed = !!info.syllabusGuessed;
  renderSuggestHint();
}

export async function markSyllabus(fileName: string | null) {
  if (!state.course) return;
  const info = await window.bella.setSyllabus(state.course, fileName);
  state.syllabus = info.syllabus;
  state.syllabusGuessed = !!info.syllabusGuessed;
  renderFiles();
  renderSuggestHint();
}

function renderSuggestHint() {
  const hint = $("suggest-hint");
  hint.textContent = state.syllabus
    ? `Uses the syllabus plus your other course files.`
    : "Uses your course files. Mark the syllabus in Files for better picks.";
}

const suggestBtn = $<HTMLButtonElement>("suggest-btn");
const suggestPanel = $<HTMLDivElement>("suggest-panel");

export function hideSuggestions() {
  suggestPanel.classList.add("hidden");
  suggestPanel.innerHTML = "";
}

async function runSuggestions() {
  if (!state.course || state.suggesting) return;
  const course = state.course;
  state.suggesting = true;
  suggestBtn.disabled = true;
  suggestBtn.textContent = "Reading course material…";
  hideSuggestions();
  try {
    const result = await window.bella.suggestTasks(course);
    if (course !== state.course) return;
    renderSuggestions(course, result);
  } finally {
    state.suggesting = false;
    suggestBtn.disabled = false;
    suggestBtn.textContent = "✦ Suggest tasks";
  }
}

function renderSuggestions(course: string, result: BellaSuggestResult) {
  suggestPanel.innerHTML = "";
  suggestPanel.classList.remove("hidden");

  if (!result.ok) {
    suggestPanel.appendChild(el("div", "suggest-error", result.error || "Something went wrong."));
    const actions = el("div", "suggest-actions");
    const close = el("button", "text-btn", "Dismiss");
    close.addEventListener("click", hideSuggestions);
    actions.appendChild(close);
    suggestPanel.appendChild(actions);
    return;
  }

  const tasks = result.tasks ?? [];
  let head = tasks.length
    ? `${tasks.length} suggestion${tasks.length === 1 ? "" : "s"} from ${(result.usedFiles ?? []).join(", ")}.`
    : "No new tasks found in the course material.";
  if (result.skippedFiles?.length) head += ` Skipped (too long to fit): ${result.skippedFiles.join(", ")}.`;
  if (tasks.some((t) => !t.dueDate)) head += " Pick a date for any without one.";
  suggestPanel.appendChild(el("div", "suggest-head", head));

  const rows: { task: BellaSuggestedTask; check: HTMLInputElement; date: HTMLInputElement }[] = [];
  for (const task of tasks) {
    const row = el("div", "suggest-row");
    const check = el("input");
    check.type = "checkbox";
    check.checked = true;
    const body = el("div", "suggest-body");
    body.appendChild(el("div", "hw-title", task.title));
    if (task.notes) body.appendChild(el("div", "suggest-notes", task.notes));
    const date = el("input");
    date.type = "date";
    date.value = task.dueDate ?? "";
    date.title = "Due date";
    body.appendChild(date);
    row.append(check, body);
    suggestPanel.appendChild(row);
    rows.push({ task, check, date });
  }

  const actions = el("div", "suggest-actions");
  const dismiss = el("button", "text-btn", "Dismiss");
  dismiss.addEventListener("click", hideSuggestions);
  actions.appendChild(dismiss);
  if (rows.length) {
    const add = el("button", "primary", "Add selected");
    add.addEventListener("click", async () => {
      const chosen = rows.filter((r) => r.check.checked);
      let missing = false;
      for (const r of chosen) {
        r.date.classList.toggle("missing", !r.date.value);
        if (!r.date.value) missing = true;
      }
      if (missing || chosen.length === 0) return;
      for (const r of chosen) {
        await window.bella.homework.add(course, {
          title: r.task.title,
          dueDate: r.date.value,
          ...(r.task.dueTime && r.date.value === r.task.dueDate ? { dueTime: r.task.dueTime } : {}),
          ...(r.task.notes ? { notes: r.task.notes } : {}),
        });
      }
      hideSuggestions();
      await loadHomework();
    });
    actions.appendChild(add);
  }
  suggestPanel.appendChild(actions);
}

suggestBtn.addEventListener("click", () => void runSuggestions());
