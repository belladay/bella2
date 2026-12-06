// Overview page: one card per course.
import { state } from "./state.js";
import { $, courseColor, el, pct } from "./ui.js";
import { selectCourse } from "./courses.js";
import { describeDue, formatShortDate, parseISODate } from "./dates.js";

function formatDuration(seconds: number): string {
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export async function loadOverview() {
  const data = await window.bella.overview();
  if (state.view !== "overview") return;
  renderOverview(data);
}

function renderOverview(data: BellaOverviewCourse[]) {
  const grid = $("overview-grid");
  grid.innerHTML = "";
  if (data.length === 0) {
    grid.appendChild(el("div", "empty", "No courses yet. Click + next to Courses to add one."));
    return;
  }
  const maxDay = Math.max(1, ...data.flatMap((c) => c.study.last7.map((d) => d.seconds)));
  for (const c of data) {
    const color = courseColor(c.course);
    const card = el("div", "ov-card");
    const title = el("div", "ov-title");
    const dot = el("span", "ov-dot");
    dot.style.background = color;
    title.append(dot, document.createTextNode(c.course));
    card.appendChild(title);

    const stats = el("div", "ov-stats");
    const stat = (k: string, v: string, sub: string, subClass = "") => {
      const box = el("div", "ov-stat");
      box.append(el("div", "k", k), el("div", "v", v), el("div", `s ${subClass}`, sub));
      return box;
    };
    const g = c.grade;
    let gradeSub = g.totalWeight > 0 ? `${pct(g.gradedWeight)} marked` : "No assessments yet";
    let gradeClass = "";
    if (g.target !== undefined && g.neededForTarget !== null && g.remainingWeight > 0) {
      if (g.neededForTarget > 100) {
        gradeSub = `${pct(g.target)} target out of reach`;
        gradeClass = "bad";
      } else if (g.neededForTarget > 0) {
        gradeSub = `Need ${pct(g.neededForTarget)} on the rest for ${pct(g.target)}`;
      } else {
        gradeSub = `${pct(g.target)} target locked in`;
      }
    }
    stats.append(
      stat("Grade", g.current === null ? "—" : pct(g.current), gradeSub, gradeClass),
      stat(
        "Study this week",
        formatDuration(c.study.weekSeconds),
        `${formatDuration(c.study.todaySeconds)} today · ${c.study.weekQuestions} question${c.study.weekQuestions === 1 ? "" : "s"}`
      )
    );
    card.appendChild(stats);

    const bars = el("div", "ov-bars");
    for (const d of c.study.last7) {
      const bar = el("div", "ov-bar");
      const fill = el("div", "fill");
      fill.style.height = `${Math.round((d.seconds / maxDay) * 32)}px`;
      fill.style.background = color;
      bar.title = `${formatShortDate(d.date)}: ${formatDuration(d.seconds)}`;
      bar.append(fill, el("div", "d", parseISODate(d.date).toLocaleDateString(undefined, { weekday: "narrow" })));
      bars.appendChild(bar);
    }
    card.appendChild(bars);

    const next = el("div", "ov-next");
    if (c.nextDue) {
      next.append(
        document.createTextNode(`${c.openHomework} open · next: `),
        el("b", undefined, c.nextDue.title),
        document.createTextNode(` · ${describeDue({ ...c.nextDue, done: false })}`)
      );
    } else {
      next.textContent = "No open homework";
    }
    card.appendChild(next);
    card.addEventListener("click", () => void selectCourse(c.course, "grades"));
    grid.appendChild(card);
  }
}
