// The coloured banner across the top of a course: name, who teaches it, and three quick numbers
// (grade, study time this week, what's due next). Built from data the app already has.
import { state } from "./state.js";
import { $, courseColor, el, formatDuration, pct } from "./ui.js";
import { describeDue } from "./dates.js";

/** Fetched once per course open: study time this week and the main contact line. */
const extras = new Map<string, { weekSeconds: number; teacher: string }>();

/** Fetches the study time and teacher for the open course, then redraws. */
export async function loadCourseBanner() {
  const course = state.course;
  if (!course) return renderCourseBanner();
  const [overview, details] = await Promise.all([window.bella.overview(), window.bella.details.load(course)]);
  const study = overview.find((c) => c.course === course)?.study.weekSeconds ?? 0;
  extras.set(course, { weekSeconds: study, teacher: teacherLine(details.contacts) });
  if (course === state.course) renderCourseBanner();
}

/** "Dr. Lee · Office hours Tue 2–4pm", from the instructor (or first) contact. */
function teacherLine(contacts: BellaContact[]): string {
  const c = contacts.find((x) => /prof|instructor|lecturer/i.test(x.role ?? "")) ?? contacts[0];
  if (!c) return "";
  return [c.name, c.officeHours ? `Office hours ${c.officeHours}` : ""].filter(Boolean).join(" · ");
}

function stat(label: string, value: string, sub?: string) {
  const box = el("div", "banner-stat");
  box.append(el("div", "banner-k", label), el("div", "banner-v", value));
  if (sub) box.appendChild(el("div", "banner-s", sub));
  return box;
}

/** Redraws from state; cheap, so homework, grades and files call it whenever they change. */
export function renderCourseBanner() {
  const banner = $("course-banner");
  const course = state.course;
  banner.classList.toggle("empty-banner", !course);
  const stats = $("banner-stats");
  stats.innerHTML = "";
  const sub = $("banner-sub");
  if (!course) {
    banner.style.removeProperty("--course");
    sub.textContent = "";
    return;
  }
  banner.style.setProperty("--course", courseColor(course));
  const extra = extras.get(course);
  sub.textContent = extra?.teacher ?? "";
  sub.classList.toggle("hidden", !extra?.teacher);

  const g = state.grades?.summary;
  const gradeSub = g && g.totalWeight > 0 ? `${pct(g.gradedWeight)} marked` : undefined;
  const next = state.homework.find((h) => !h.done); // homework comes sorted by due date
  stats.append(
    stat("Grade", g?.current == null ? "—" : pct(g.current), gradeSub),
    stat("This week", extra ? formatDuration(extra.weekSeconds) : "—", "studied"),
    stat("Next due", next ? next.title : "Nothing", next ? describeDue(next) : "All caught up")
  );
}
