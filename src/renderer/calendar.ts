// Calendar page: month grid, upcoming list, recent announcements.
import { state } from "./state.js";
import { $, cleanError, courseColor, courseLabel, el, NO_COURSE } from "./ui.js";
import { selectCourse } from "./courses.js";
import { homeworkRow } from "./homework.js";
import { announcementCard } from "./announcements.js";
import { describeDue, formatShortDate, parseISODate, toISODate, todayISO } from "./dates.js";

export async function loadCalendar() {
  [state.allHomework, state.recentAnnouncements] = await Promise.all([
    window.bella.homework.all(),
    window.bella.announcements.recent(),
  ]);
  renderCalendar();
  renderRecentAnnouncements();
}

function renderRecentAnnouncements() {
  const list = $("cal-ann-list");
  list.innerHTML = "";
  $("cal-ann-section").classList.toggle("hidden", state.recentAnnouncements.length === 0);
  for (const a of state.recentAnnouncements) {
    const card = announcementCard(a, a.course!, { compact: true });
    card.addEventListener("click", () => void selectCourse(a.course!, "announcements"));
    list.appendChild(card);
  }
}

function renderCalendar() {
  const month = state.calMonth;
  $("cal-title").textContent = month.toLocaleDateString(undefined, { month: "long", year: "numeric" });

  const byDate = new Map<string, BellaHomework[]>();
  for (const h of state.allHomework) {
    const list = byDate.get(h.dueDate) ?? [];
    list.push(h);
    byDate.set(h.dueDate, list);
  }

  const grid = $("cal-grid");
  grid.innerHTML = "";
  const start = new Date(month.getFullYear(), month.getMonth(), 1 - month.getDay());
  const today = todayISO();
  const MAX_CHIPS = 3;
  for (let i = 0; i < 42; i++) {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const iso = toISODate(day);
    const cell = el("div", "cal-day");
    if (day.getMonth() !== month.getMonth()) cell.classList.add("other");
    if (iso === today) cell.classList.add("today");
    if (iso === state.calSelected) cell.classList.add("selected");
    cell.addEventListener("click", () => selectDay(iso === state.calSelected ? null : iso));
    cell.appendChild(el("div", "cal-date", String(day.getDate())));
    const items = byDate.get(iso) ?? [];
    for (const h of items.slice(0, MAX_CHIPS)) {
      const chip = el("div", `cal-chip${h.done ? " done" : ""}`, h.title);
      chip.style.background = courseColor(h.course!);
      chip.title = `${courseLabel(h.course!)}: ${h.title}\n${describeDue(h)}`;
      cell.appendChild(chip);
    }
    if (items.length > MAX_CHIPS) cell.appendChild(el("div", "cal-more", `+${items.length - MAX_CHIPS} more`));
    grid.appendChild(cell);
  }

  renderSideList(byDate);
}

/**
 * The right-hand list: everything still open (Upcoming), or, with a day picked,
 * everything due that day (done items included) with an X to go back.
 */
function renderSideList(byDate: Map<string, BellaHomework[]>) {
  const day = state.calSelected;
  $("cal-side-title").textContent = day
    ? parseISODate(day).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })
    : "Upcoming";
  $("cal-day-close").classList.toggle("hidden", !day);

  const list = $("upcoming-list");
  list.innerHTML = "";
  // Upcoming: everything still open, then what you've ticked off this week (from Sunday) at the bottom.
  // A picked day: everything due that day, done items last.
  const weekStart = toISODate(new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() - new Date().getDay()));
  const all = day ? byDate.get(day) ?? [] : state.allHomework;
  const open = all.filter((h) => !h.done);
  const done = all.filter((h) => h.done && (day || h.dueDate >= weekStart));
  const items = [...open, ...done];
  if (items.length === 0) {
    list.appendChild(
      el("div", "empty", day ? `Nothing due on ${formatShortDate(day)}. Press + to add something.` : "Nothing coming up. Press + to add something, or add homework from a course's Homework tab.")
    );
  }
  for (const h of items) {
    if (!day && h === done[0]) list.appendChild(el("div", "hw-group", "Done this week"));
    const openCourse = h.course === NO_COURSE ? undefined : () => void selectCourse(h.course!, "homework");
    list.appendChild(homeworkRow(h, h.course!, { showCourse: true, onOpen: openCourse }));
  }
}

// ---------- adding from the calendar ----------

const addForm = $<HTMLFormElement>("cal-add-form");
const addTitle = $<HTMLInputElement>("cal-add-title");
const addCourse = $<HTMLSelectElement>("cal-add-course");
const addDate = $<HTMLInputElement>("cal-add-date");
const addTime = $<HTMLInputElement>("cal-add-time");
const addError = $("cal-add-error");

/** Opens the add form for the picked day (or today), with the current course chosen. */
function openAddForm() {
  addError.classList.add("hidden");
  addCourse.innerHTML = "";
  for (const c of state.courses) {
    const opt = el("option", undefined, c);
    opt.value = c;
    addCourse.appendChild(opt);
  }
  // Things that aren't for a course (a meeting, an appointment) go under "No course".
  const none = el("option", undefined, "No course");
  none.value = NO_COURSE;
  addCourse.appendChild(none);
  addCourse.value = state.course && state.courses.includes(state.course) ? state.course : state.courses[0] ?? NO_COURSE;
  addDate.value = state.calSelected ?? todayISO();
  addTime.value = "";
  addTitle.value = "";
  addForm.classList.remove("hidden");
  addTitle.focus();
}

function closeAddForm() {
  addForm.classList.add("hidden");
}

function showAddError(msg: string) {
  addError.textContent = msg;
  addError.classList.remove("hidden");
}

addForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  addError.classList.add("hidden");
  const title = addTitle.value.trim();
  if (!title) return showAddError("Give it a title.");
  if (!addDate.value) return showAddError("Pick a date.");
  try {
    await window.bella.homework.add(addCourse.value, { // "" = no course
      title,
      dueDate: addDate.value,
      ...(addTime.value ? { dueTime: addTime.value } : {}),
    });
    // Show the day it landed on.
    const day = parseISODate(addDate.value);
    state.calMonth = new Date(day.getFullYear(), day.getMonth(), 1);
    state.calSelected = addDate.value;
    closeAddForm();
    await loadCalendar();
  } catch (err) {
    showAddError(cleanError(err));
  }
});
addForm.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeAddForm();
});
$("cal-add-cancel").addEventListener("click", closeAddForm);
$("cal-day-add").addEventListener("click", () => (addForm.classList.contains("hidden") ? openAddForm() : closeAddForm()));

function selectDay(day: string | null) {
  // Keep an open add form in step with the picked day.
  if (!addForm.classList.contains("hidden")) addDate.value = day ?? todayISO();
  state.calSelected = day;
  renderCalendar();
}

function shiftMonth(delta: number) {
  state.calMonth = new Date(state.calMonth.getFullYear(), state.calMonth.getMonth() + delta, 1);
  renderCalendar();
}

$("cal-day-close").addEventListener("click", () => selectDay(null));
$("cal-prev").addEventListener("click", () => shiftMonth(-1));
$("cal-next").addEventListener("click", () => shiftMonth(1));
$("cal-today").addEventListener("click", () => {
  const now = new Date();
  state.calMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  renderCalendar();
});
