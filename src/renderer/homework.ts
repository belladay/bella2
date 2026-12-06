// Homework tab: list, add, tick off, delete.
import { state } from "./state.js";
import { $, cleanError, courseColor, el } from "./ui.js";
import { loadCalendar } from "./calendar.js";
import { describeDue, dueStatus, toISODate } from "./dates.js";

const hwForm = $<HTMLFormElement>("hw-form");
export const hwTitle = $<HTMLInputElement>("hw-title");
const hwDate = $<HTMLInputElement>("hw-date");
const hwTime = $<HTMLInputElement>("hw-time");
const hwError = $<HTMLDivElement>("hw-error");
const hwList = $<HTMLDivElement>("hw-list");
const hwBadge = $<HTMLSpanElement>("hw-badge");

export function homeworkRow(h: BellaHomework, course: string, opts: { showCourse?: boolean; onOpen?: () => void } = {}) {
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
    const tag = el("span", "course-tag", course);
    tag.style.background = courseColor(course);
    title.appendChild(tag);
  }
  title.appendChild(document.createTextNode(h.title));
  const dueClass = status === "overdue" ? " overdue" : status === "soon" ? " soon" : "";
  body.append(title, el("div", `hw-due${dueClass}`, describeDue(h)));
  if (h.notes) body.appendChild(el("div", "suggest-notes", h.notes));
  row.append(check, body);

  if (!opts.showCourse) {
    const del = el("button", "hw-delete", "×");
    del.title = "Delete";
    del.addEventListener("click", () => void removeHomework(course, h.id));
    row.appendChild(del);
  }
  if (opts.onOpen) row.addEventListener("click", opts.onOpen);
  return row;
}

function renderHomework() {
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

async function refreshAfterHomeworkChange() {
  if (state.view === "calendar") await loadCalendar();
  else await loadHomework();
}

async function toggleHomework(course: string, id: string, done: boolean) {
  await window.bella.homework.update(course, id, { done });
  await refreshAfterHomeworkChange();
}

async function removeHomework(course: string, id: string) {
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
