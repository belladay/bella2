// Streaks, XP and badges: the sidebar streak chip, the progress row on Today,
// and the "+25 XP" pop. Points are awarded in main (homework, topics) or
// reported from here (flashcards, focus rounds); main tells us after each one.
import { state } from "./state.js";
import { $, el, toast } from "./ui.js";
import { showView } from "./views.js";

const chip = $<HTMLButtonElement>("streak-chip");

const FLAME =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.48 12.35c-1.57-4.08-7.16-4.3-5.81-10.23.1-.44-.37-.78-.75-.55C9.29 3.71 6.68 8 8.87 13.62c.18.46-.36.89-.75.59-1.81-1.37-2-3.34-1.84-4.75.06-.52-.62-.77-.91-.34C4.69 10.16 4 11.84 4 14.37c.38 5.6 5.11 7.32 6.81 7.54 2.43.31 5.06-.14 6.95-1.87 2.08-1.93 2.84-5.01 1.72-7.69z"/></svg>';
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8-4.3-4.1 5.9-.9z"/></svg>';

/** Reloads progress and redraws the chip (and Today's row when it's showing). */
export async function loadProgress() {
  const p = await window.bella.progress.load();
  for (const name of p.newBadges) toast(`Badge unlocked: ${name}`);
  renderChip(p);
  if (state.view === "today") renderTodayProgress(p);
}

function streakLine(p: BellaProgress): string {
  if (p.streak === 0) return p.doneToday ? "Started today" : "Study 10 min to start one";
  if (!p.doneToday) return "Study 10 min today to keep it";
  return p.restDays ? `${p.restDays} rest day${p.restDays === 1 ? "" : "s"} banked` : "Kept it going today";
}

function renderChip(p: BellaProgress) {
  chip.innerHTML = "";
  const icon = el("span", `streak-icon${p.streak > 0 ? " lit" : ""}`);
  icon.innerHTML = FLAME;
  const text = el("span", "streak-text");
  text.append(el("span", "streak-days", `${p.streak}-day streak`), el("span", "streak-sub", streakLine(p)));
  chip.append(icon, text);
  chip.classList.toggle("at-risk", p.streak > 0 && !p.doneToday);
}

function card(className: string) {
  return el("div", `today-stat ${className}`);
}

function renderTodayProgress(p: BellaProgress) {
  const row = $("today-progress");
  row.innerHTML = "";

  // Streak: count plus this week's days.
  const streak = card("progress-streak");
  const head = el("div", "progress-head");
  const icon = el("span", `streak-icon big${p.streak > 0 ? " lit" : ""}`);
  icon.innerHTML = FLAME;
  const t = el("div");
  t.append(el("div", "today-k", "Streak"), el("div", "today-v", p.streak === 1 ? "1 day" : `${p.streak} days`));
  head.append(icon, t);
  const week = el("div", "progress-week");
  const letters = ["S", "M", "T", "W", "T", "F", "S"];
  p.week.forEach((d, i) => {
    const cell = el("div", "progress-day");
    const dot = el("span", `progress-dot ${d.state}`);
    dot.dataset.tip = { active: "Studied", rest: "Rest day used", missed: "Missed", open: "Not yet" }[d.state];
    cell.append(dot, el("span", "progress-letter", letters[i]));
    week.appendChild(cell);
  });
  streak.append(head, week, el("div", "today-s", streakLine(p)));

  // Level: XP bar toward the next level.
  const level = card("progress-level");
  const lh = el("div", "progress-head spread");
  lh.append(el("div", "today-k", `Level ${p.level}`));
  if (p.todayXp > 0) lh.appendChild(el("span", "xp-today", `+${p.todayXp} XP today`));
  const bar = el("div", "xp-bar");
  const fill = el("div", "xp-fill");
  fill.style.width = `${Math.round((p.levelInto / p.levelNeed) * 100)}%`;
  bar.appendChild(fill);
  level.append(lh, el("div", "today-v", `${p.levelInto} / ${p.levelNeed} XP`), bar, el("div", "today-s", `${p.levelNeed - p.levelInto} XP to level ${p.level + 1}`));
  level.dataset.tip = "XP: homework done +25, topic studied +10, flashcard right +5, focus round +20. Unticking takes it back.";

  // Badges: earned ones glow, the rest show what earns them.
  const badges = card("progress-badges");
  const earned = p.badges.filter((b) => b.earned).length;
  const bh = el("div", "progress-head spread");
  bh.append(el("div", "today-k", "Badges"), el("span", "today-s", `${earned} of ${p.badges.length}`));
  const grid = el("div", "badge-grid");
  for (const b of p.badges) {
    const badge = el("span", `badge-icon${b.earned ? " earned" : ""}`);
    badge.innerHTML = STAR;
    badge.dataset.tip = b.earned ? `${b.name}\nEarned ${b.earned}` : `${b.name}\n${b.how}`;
    badge.setAttribute("aria-label", b.earned ? `${b.name}, earned` : `${b.name}, locked: ${b.how}`);
    grid.appendChild(badge);
  }
  const next = p.badges.find((b) => !b.earned);
  badges.append(bh, grid, el("div", "today-s", next ? `Next: ${next.name}` : "You've earned them all!"));

  row.append(streak, level, badges);
}

/** A "+25 XP" that floats up from the streak chip. */
function xpPop(gained: number) {
  const pop = el("div", "xp-pop", `+${gained} XP`);
  const r = chip.getBoundingClientRect();
  pop.style.left = `${r.left + r.width / 2}px`;
  pop.style.top = `${r.top}px`;
  document.body.appendChild(pop);
  setTimeout(() => pop.remove(), 1200);
}

window.bella.onProgress(({ gained, newBadges }) => {
  if (gained > 0) xpPop(gained);
  for (const name of newBadges) toast(`Badge unlocked: ${name}`);
  void loadProgress();
});

chip.addEventListener("click", () => {
  if (!state.busy) showView("today");
});
