// Homework tab: list, add, tick off, edit, delete. homeworkRow is also used by the calendar.
import { state } from "./state.js";
import { renderCourseBanner } from "./courseBanner.js";
import { $, cleanError, confirmDelete, courseColor, courseLabel, el } from "./ui.js";
import { loadCalendar } from "./calendar.js";
import { loadToday } from "./today.js";
import { openAssignment } from "./assignment.js";
import { describeDue, dueStatus, toISODate } from "./dates.js";

const hwForm = $<HTMLFormElement>("hw-form");
export const hwTitle = $<HTMLInputElement>("hw-title");
const hwDate = $<HTMLInputElement>("hw-date");
const hwTime = $<HTMLInputElement>("hw-time");
const hwError = $<HTMLDivElement>("hw-error");
const hwList = $<HTMLDivElement>("hw-list");
const hwBadge = $<HTMLSpanElement>("hw-badge");

/** The homework item being edited (course + id), if any. */
let editing: string | null = null;
const editKey = (course: string, id: string) => `${course}\n${id}`;

export function homeworkRow(h: BellaHomework, course: string, opts: { showCourse?: boolean; onOpen?: () => void } = {}) {
  if (editing === editKey(course, h.id)) return homeworkEditor(h, course);
  const status = dueStatus(h);
  const row = el("div", `hw-item${h.done ? " done" : ""}`);

  const check = el("input");
  check.type = "checkbox";
  check.checked = h.done;
  check.title = h.done ? "Mark as not done" : "Mark as done";
  check.addEventListener("click", (e) => e.stopPropagation());
  check.addEventListener("change", () => void toggleHomework(course, h.id, check.checked));

  const body = el("div", "hw-body");
  const title = el("div", "hw-title");
  if (opts.showCourse) {
    const tag = el("span", "course-tag", courseLabel(course));
    tag.style.background = courseColor(course);
    title.appendChild(tag);
  }
  title.appendChild(document.createTextNode(h.title));
  const dueClass = status === "overdue" ? " overdue" : status === "soon" ? " soon" : "";
  body.append(title, el("div", `hw-due${dueClass}`, describeDue(h)));
  if (h.notes) body.appendChild(el("div", "suggest-notes", h.notes));
  row.append(check, body);

  // An arrow to open the assignment page, and a ⋮ menu (shown on hover) for edit and delete.
  const open = el("button", "hw-open", "›");
  open.title = "Open this assignment's page";
  open.addEventListener("click", (e) => {
    e.stopPropagation();
    void openAssignment(course, h.id);
  });
  const more = el("button", "hw-more", "⋮");
  more.title = "Edit or delete";
  more.addEventListener("click", (e) => {
    e.stopPropagation();
    void homeworkMenu(h, course);
  });
  row.append(more, open);
  if (opts.onOpen) row.addEventListener("click", opts.onOpen);
  return row;
}

async function homeworkMenu(h: BellaHomework, course: string) {
  const choice = await window.bella.showMenu([
    { id: "open", label: "Open page" },
    { id: "edit", label: "Edit…" },
    { id: "delete", label: "Delete…", separatorBefore: true },
  ]);
  if (choice === "open") void openAssignment(course, h.id);
  else if (choice === "edit") {
    editing = editKey(course, h.id);
    void refreshAfterHomeworkChange();
  } else if (choice === "delete") {
    if (await confirmDelete(`"${h.title}"`)) void removeHomework(course, h.id);
  }
}

/** The item turned into a small form: title, date, time, notes. */
function homeworkEditor(h: BellaHomework, course: string) {
  const form = el("form", "hw-editor");
  const title = el("input");
  title.type = "text";
  title.value = h.title;
  title.maxLength = 200;
  title.placeholder = "Title";
  const date = el("input");
  date.type = "date";
  date.value = h.dueDate;
  const time = el("input");
  time.type = "time";
  time.value = h.dueTime ?? "";
  time.title = "Due time (optional)";
  const notes = el("input");
  notes.type = "text";
  notes.value = h.notes ?? "";
  notes.placeholder = "Notes (optional)";
  const row = el("div", "hw-form-row");
  row.append(date, time);
  const error = el("div", "form-error hidden");
  const actions = el("div", "hw-editor-actions");
  const cancel = el("button", "text-btn", "Cancel");
  cancel.type = "button";
  const save = el("button", "primary", "Save");
  save.type = "submit";
  actions.append(cancel, save);
  form.append(title, row, notes, error, actions);

  const close = () => {
    editing = null;
    void refreshAfterHomeworkChange();
  };
  cancel.addEventListener("click", close);
  form.addEventListener("click", (e) => e.stopPropagation());
  form.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      await window.bella.homework.update(course, h.id, {
        title: title.value,
        dueDate: date.value,
        dueTime: time.value,
        notes: notes.value,
      });
      close();
    } catch (err) {
      error.textContent = cleanError(err);
      error.classList.remove("hidden");
    }
  });
  setTimeout(() => title.focus());
  return form;
}

function renderHomework() {
  renderCourseBanner();
  hwList.innerHTML = "";
  const open = state.homework.filter((h) => !h.done);
  const done = state.homework.filter((h) => h.done);
  const overdue = open.filter((h) => dueStatus(h) === "overdue");

  hwBadge.textContent = String(open.length);
  hwBadge.classList.toggle("hidden", open.length === 0);
  hwBadge.classList.toggle("warn", overdue.length > 0);

  if (!state.course) return;
  if (state.homework.length === 0) {
    hwList.appendChild(el("div", "empty", "Nothing due. Add homework above and it shows up here and on the calendar."));
    return;
  }
  const groups: [string, BellaHomework[]][] = [
    ["Overdue", overdue],
    ["To do", open.filter((h) => dueStatus(h) !== "overdue")],
    ["Done", done],
  ];
  for (const [label, items] of groups) {
    if (items.length === 0) continue;
    hwList.appendChild(el("div", "hw-group", label));
    for (const h of items) hwList.appendChild(homeworkRow(h, state.course));
  }
}

export async function loadHomework() {
  if (!state.course) {
    state.homework = [];
    renderHomework();
    return;
  }
  const course = state.course;
  const items = await window.bella.homework.list(course);
  if (course !== state.course) return;
  state.homework = items;
  renderHomework();
}

export async function refreshAfterHomeworkChange() {
  if (state.view === "calendar") await loadCalendar();
  else if (state.view === "today") await loadToday();
  else await loadHomework();
}

async function toggleHomework(course: string, id: string, done: boolean) {
  await window.bella.homework.update(course, id, { done });
  await refreshAfterHomeworkChange();
}

async function removeHomework(course: string, id: string) {
  if (editing === editKey(course, id)) editing = null;
  await window.bella.homework.remove(course, id);
  await refreshAfterHomeworkChange();
}

hwForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.course) return;
  hwError.classList.add("hidden");
  const title = hwTitle.value.trim();
  if (!title) return showHwError("Give it a title.");
  if (!hwDate.value) return showHwError("Pick a due date.");
  try {
    await window.bella.homework.add(state.course, {
      title,
      dueDate: hwDate.value,
      ...(hwTime.value ? { dueTime: hwTime.value } : {}),
    });
    hwTitle.value = "";
    hwTime.value = "";
    await loadHomework();
    hwTitle.focus();
  } catch (err) {
    showHwError(cleanError(err));
  }
});

function showHwError(msg: string) {
  hwError.textContent = msg;
  hwError.classList.remove("hidden");
}

// Default the due date to a week from today.
export function resetDueDate() {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  hwDate.value = toISODate(d);
}
