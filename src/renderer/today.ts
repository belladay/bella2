// Today page: the home screen. How this week is going, what's coming up, and every course at a glance.
// Uses only data the app already keeps (homework and study time); nothing new is stored.
// Homework comes sorted by due date from main, so lists keep that order.
import { state } from "./state.js";
import { $, courseColor, courseLabel, el, formatDuration, NO_COURSE, toast } from "./ui.js";
import { selectCourse } from "./courses.js";
import { homeworkRow } from "./homework.js";
import { openAssignment } from "./assignment.js";
import { loadProgress } from "./progress.js";
import { describeDue, parseISODate, toISODate, todayISO, weekStartISO } from "./dates.js";

/** Done count from the last render, so ticking something off here gets a cheer. */
let lastDone: number | null = null;

export async function loadToday() {
  const [homework, overview] = await Promise.all([window.bella.homework.all(), window.bella.overview()]);
  if (state.view !== "today") return;
  state.allHomework = homework;
  renderToday(homework, overview);
  void loadProgress();
}

/** This week, Sunday to Saturday. */
function weekRange() {
  const start = weekStartISO();
  const s = parseISODate(start);
  return { start, end: toISODate(new Date(s.getFullYear(), s.getMonth(), s.getDate() + 6)) };
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Up late";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

function cheer(done: number, total: number): string {
  if (total === 0) return "Nothing due this week.";
  if (done === total) return "Everything's done this week.";
  if (done === 0) return "Let's get one thing done.";
  if (total - done === 1) return "One left this week.";
  return done / total >= 0.5 ? "Over halfway there." : "Nice start, keep it rolling.";
}

function renderToday(homework: BellaHomework[], overview: BellaOverviewCourse[]) {
  const today = todayISO();
  const week = weekRange();
  const inWeek = homework.filter((h) => h.dueDate >= week.start && h.dueDate <= week.end);
  const done = inWeek.filter((h) => h.done).length;
  const total = inWeek.length;
  const overdue = homework.filter((h) => !h.done && h.dueDate < today);
  const open = homework.filter((h) => !h.done);

  if (lastDone !== null && done > lastDone) {
    toast(done === total ? "That's everything for this week. Nice work!" : `Nice! ${total - done} left this week.`);
  }
  lastDone = done;

  $("today-date").textContent = new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
  $("today-greeting").textContent = `${greeting()}. ${cheer(done, total)}`;

  renderStats(done, total, overdue.length, open[0], overview);
  renderList(homework, week.start);
  renderCourseCards(overview);
}

function statCard(label: string) {
  const card = el("div", "today-stat");
  card.appendChild(el("div", "today-k", label));
  return card;
}

function renderStats(done: number, total: number, overdue: number, next: BellaHomework | undefined, overview: BellaOverviewCourse[]) {
  const row = $("today-stats");
  row.innerHTML = "";

  // This week: a ring that fills as you tick things off.
  const weekCard = el("div", "today-stat today-week");
  const ring = el("div", "today-ring");
  const deg = total ? Math.round((done / total) * 360) : 0;
  ring.style.background = `conic-gradient(var(--accent) ${deg}deg, var(--accent-soft) 0)`;
  ring.appendChild(el("div", "today-ring-inner", total ? `${done}/${total}` : "0"));
  const weekText = el("div");
  weekText.append(
    el("div", "today-k", "This week"),
    el("div", "today-v", total === 0 ? "Nothing due" : done === total ? "All done!" : `${total - done} left to go`)
  );
  weekCard.append(ring, weekText);
  if (total > 0 && done === total) weekCard.classList.add("complete");

  // Study time from the existing tracker, with a tiny 7-day chart.
  const studyCard = statCard("Studied today");
  const todaySecs = overview.reduce((s, c) => s + c.study.todaySeconds, 0);
  const weekSecs = overview.reduce((s, c) => s + c.study.weekSeconds, 0);
  studyCard.append(el("div", "today-v", formatDuration(todaySecs)), el("div", "today-s", `${formatDuration(weekSecs)} this week`));
  const days = new Map<string, number>();
  for (const c of overview) for (const d of c.study.last7) days.set(d.date, (days.get(d.date) ?? 0) + d.seconds);
  const max = Math.max(1, ...days.values());
  const bars = el("div", "today-bars");
  for (const [date, secs] of days) {
    const bar = el("div", "today-bar");
    bar.style.height = `${Math.max(3, Math.round((secs / max) * 26))}px`;
    bar.title = `${parseISODate(date).toLocaleDateString(undefined, { weekday: "short" })}: ${formatDuration(secs)}`;
    if (date === todayISO()) bar.classList.add("now");
    bars.appendChild(bar);
  }
  studyCard.appendChild(bars);

  // Next up: the soonest open item; click to open its page.
  const nextCard = statCard("Next up");
  if (next) {
    nextCard.classList.add("clickable");
    const title = el("div", "today-v today-next");
    const dot = el("span", "course-dot");
    dot.style.background = courseColor(next.course!);
    title.append(dot, document.createTextNode(next.title));
    nextCard.append(title, el("div", "today-s", `${courseLabel(next.course!)} · ${describeDue(next)}`));
    nextCard.addEventListener("click", () => void openAssignment(next.course!, next.id));
  } else {
    nextCard.append(el("div", "today-v", "All clear"), el("div", "today-s", "Nothing open right now"));
  }

  // Overdue: a gentle nudge, or a little reassurance.
  const overdueCard = statCard("Overdue");
  overdueCard.classList.add(overdue ? "warn" : "good");
  overdueCard.append(
    el("div", "today-v", overdue ? String(overdue) : "None"),
    el("div", "today-s", overdue ? `Item${overdue === 1 ? "" : "s"} past due, listed first below` : "You're all caught up")
  );

  row.append(weekCard, studyCard, nextCard, overdueCard);
}

/** Overdue and the next 7 days, then what you've ticked off this week. */
function renderList(homework: BellaHomework[], weekStart: string) {
  const list = $("today-list");
  list.innerHTML = "";
  const horizon = toISODate(new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() + 7));
  const open = homework.filter((h) => !h.done && h.dueDate <= horizon);
  const done = homework.filter((h) => h.done && h.dueDate >= weekStart && h.dueDate <= horizon);
  const later = homework.filter((h) => !h.done && h.dueDate > horizon).length;

  if (open.length === 0 && done.length === 0) {
    list.appendChild(el("div", "empty", "Nothing due in the next week. Add homework from a course or the Calendar."));
  }
  for (const h of open) {
    const course = h.course!;
    const onOpen = course === NO_COURSE ? undefined : () => void selectCourse(course, "homework");
    list.appendChild(homeworkRow(h, course, { showCourse: true, onOpen }));
  }
  if (done.length) list.appendChild(el("div", "hw-group", "Done this week"));
  for (const h of done) list.appendChild(homeworkRow(h, h.course!, { showCourse: true }));
  $("today-later").textContent = later ? `+${later} more after next week` : "";
}

function renderCourseCards(overview: BellaOverviewCourse[]) {
  const grid = $("today-courses");
  grid.innerHTML = "";
  if (overview.length === 0) {
    grid.appendChild(el("div", "empty", "No courses yet. Click + next to Courses to add one."));
    return;
  }
  for (const c of overview) {
    const color = courseColor(c.course);
    const card = el("button", "today-course");
    card.style.borderLeftColor = color;
    const name = el("div", "today-course-name", c.course);
    const meta = el("div", "today-s", `${c.openHomework} open · ${formatDuration(c.study.weekSeconds)} this week`);
    const next = el("div", "today-s", c.nextDue ? `Next: ${c.nextDue.title}` : "No open homework");
    card.append(name, meta, next);
    card.addEventListener("click", () => void selectCourse(c.course));
    grid.appendChild(card);
  }
}
