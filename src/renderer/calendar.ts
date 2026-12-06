// Calendar page: month grid, upcoming list, recent announcements.
import { state } from "./state.js";
import { $, courseColor, el } from "./ui.js";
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
      chip.title = `${h.course}: ${h.title}\n${describeDue(h)}`;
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
  const items = day ? byDate.get(day) ?? [] : state.allHomework.filter((h) => !h.done);
  if (items.length === 0) {
    list.appendChild(
      el("div", "empty", day ? `Nothing due on ${formatShortDate(day)}.` : "Nothing coming up. Add homework from a course's Homework tab.")
    );
  }
  for (const h of items) {
    list.appendChild(homeworkRow(h, h.course!, { showCourse: true, onOpen: () => void selectCourse(h.course!, "homework") }));
  }
}

function selectDay(day: string | null) {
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
