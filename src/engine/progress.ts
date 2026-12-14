import { courseData } from "./store";
import { isoDate, StudyLog } from "./study";

/**
 * Streaks, XP, levels and badges. App-wide (not per course), saved under the
 * "progress" key in the courses folder's own .bella, next to the course folders.
 * Change the numbers here to retune it.
 */
export const XP = { homework: 25, topic: 10, card: 5, round: 20 } as const;
export type AwardKind = keyof typeof XP;
/** A day counts toward the streak with this much study, or any XP earned. */
export const STREAK_STUDY_SECONDS = 10 * 60;
/** Every this many days in a row banks a rest day, up to MAX_REST_DAYS. */
export const REST_DAY_EVERY = 7;
export const MAX_REST_DAYS = 2;
/** Focus rounds that end at or after this hour count toward Night owl. */
const LATE_HOUR = 20;
/** How far back the streak looks. */
const STREAK_LOOKBACK_DAYS = 400;

export interface Counts {
  homework: number;
  topic: number;
  card: number;
  round: number;
  lateRound: number;
}

export interface SavedProgress {
  xp: number;
  /** XP earned per day (YYYY-MM-DD). */
  days: Record<string, number>;
  counts: Counts;
  /** Badge id -> date first earned. Badges stay once earned. */
  badges: Record<string, string>;
}

interface BadgeDef {
  id: string;
  name: string;
  /** What earns it, shown in the badge's tip. */
  how: string;
  earned(c: Counts, streak: number): boolean;
}

export const BADGES: BadgeDef[] = [
  { id: "first-done", name: "First one done", how: "Tick off a homework item", earned: (c) => c.homework >= 1 },
  { id: "streak-3", name: "On a roll", how: "Study 3 days in a row", earned: (_c, s) => s >= 3 },
  { id: "focused", name: "In the zone", how: "Finish a focus round", earned: (c) => c.round >= 1 },
  { id: "curious", name: "Curious", how: "Study 5 topics", earned: (c) => c.topic >= 5 },
  { id: "streak-7", name: "Week strong", how: "Study 7 days in a row", earned: (_c, s) => s >= 7 },
  { id: "ten-done", name: "Ten down", how: "Tick off 10 homework items", earned: (c) => c.homework >= 10 },
  { id: "night-owl", name: "Night owl", how: `Finish 3 focus rounds after ${LATE_HOUR - 12}pm`, earned: (c) => c.lateRound >= 3 },
  { id: "card-shark", name: "Card shark", how: "Get 50 flashcards right", earned: (c) => c.card >= 50 },
  { id: "streak-30", name: "Unstoppable", how: "Study 30 days in a row", earned: (_c, s) => s >= 30 },
];

const KEY = "progress";
const EMPTY_COUNTS: Counts = { homework: 0, topic: 0, card: 0, round: 0, lateRound: 0 };

function withDefaults(p: Partial<SavedProgress>): SavedProgress {
  return { xp: p.xp ?? 0, days: p.days ?? {}, counts: { ...EMPTY_COUNTS, ...p.counts }, badges: p.badges ?? {} };
}

export async function loadProgress(rootDir: string): Promise<SavedProgress> {
  return withDefaults(await courseData(rootDir).read<Partial<SavedProgress>>(KEY, {}));
}

// ---------- levels ----------

/** Level 1 needs 100 XP to reach level 2, level 2 needs 200 more, and so on. */
export function levelFor(xp: number): { level: number; into: number; need: number } {
  let level = 1;
  let left = Math.max(0, xp);
  while (left >= level * 100) {
    left -= level * 100;
    level++;
  }
  return { level, into: left, need: level * 100 };
}

// ---------- streaks ----------

export type DayState = "active" | "rest" | "missed" | "open";

/**
 * Walks forward through the days before today: an active day adds to the
 * streak (and banks a rest day every REST_DAY_EVERY days); a missed day spends
 * a rest day if there is one, otherwise ends the streak. Today counts once it's
 * active, but an empty today doesn't break anything yet.
 */
export function computeStreak(active: Set<string>, today = new Date()) {
  let streak = 0;
  let bank = 0;
  const states = new Map<string, DayState>();
  for (let i = STREAK_LOOKBACK_DAYS; i >= 1; i--) {
    const date = isoDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - i));
    if (active.has(date)) {
      streak++;
      if (streak % REST_DAY_EVERY === 0) bank = Math.min(MAX_REST_DAYS, bank + 1);
      states.set(date, "active");
    } else if (streak > 0 && bank > 0) {
      bank--;
      states.set(date, "rest");
    } else {
      streak = 0;
      bank = 0;
      states.set(date, "missed");
    }
  }
  const todayKey = isoDate(today);
  const doneToday = active.has(todayKey);
  if (doneToday) streak++;
  states.set(todayKey, doneToday ? "active" : "open");
  // This week, Sunday to Saturday (days after today are "open").
  const week: { date: string; state: DayState }[] = [];
  for (let i = 0; i < 7; i++) {
    const date = isoDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay() + i));
    week.push({ date, state: states.get(date) ?? "open" });
  }
  return { streak, restDays: bank, doneToday, week };
}

/** Days that count: any XP earned, or enough study time across all courses. */
export function activeDays(progress: SavedProgress, studyLogs: StudyLog[]): Set<string> {
  const seconds = new Map<string, number>();
  for (const log of studyLogs) for (const [date, d] of Object.entries(log.days)) seconds.set(date, (seconds.get(date) ?? 0) + d.seconds);
  const out = new Set<string>();
  for (const [date, xp] of Object.entries(progress.days)) if (xp > 0) out.add(date);
  for (const [date, s] of seconds) if (s >= STREAK_STUDY_SECONDS) out.add(date);
  return out;
}

// ---------- awarding ----------

/**
 * Adds (or, with a negative count, takes back) XP for something you did, and
 * records any badges that are now earned. Returns what changed, for the toast.
 */
export async function award(
  rootDir: string,
  kind: AwardKind,
  opts: { count?: number; now?: Date } = {}
): Promise<{ gained: number; newBadges: string[] }> {
  const count = Math.trunc(opts.count ?? 1);
  const now = opts.now ?? new Date();
  const date = isoDate(now);
  let gained = 0;
  const newBadges: string[] = [];
  if (count === 0) return { gained, newBadges };
  await courseData(rootDir).update<Partial<SavedProgress>>(KEY, {}, (data) => {
    const p = withDefaults(data);
    gained = XP[kind] * count;
    p.xp = Math.max(0, p.xp + gained);
    p.days[date] = Math.max(0, (p.days[date] ?? 0) + gained);
    p.counts[kind] = Math.max(0, p.counts[kind] + count);
    if (kind === "round" && count > 0 && now.getHours() >= LATE_HOUR) p.counts.lateRound += count;
    for (const b of BADGES) {
      // Streak badges are checked when progress loads (checkStreakBadges), since streaks need study time.
      if (!p.badges[b.id] && b.earned(p.counts, 0)) {
        p.badges[b.id] = date;
        newBadges.push(b.name);
      }
    }
    return p;
  });
  return { gained, newBadges };
}

/** Records streak badges reached without an award (e.g. from study time alone). */
export async function checkStreakBadges(rootDir: string, streak: number, now = new Date()): Promise<string[]> {
  const current = await loadProgress(rootDir);
  const due = BADGES.filter((b) => !current.badges[b.id] && b.earned(current.counts, streak));
  if (due.length === 0) return [];
  await courseData(rootDir).update<Partial<SavedProgress>>(KEY, {}, (data) => {
    const p = withDefaults(data);
    for (const b of due) p.badges[b.id] ??= isoDate(now);
    return p;
  });
  return due.map((b) => b.name);
}

// ---------- what the window shows ----------

export interface ProgressSummary {
  xp: number;
  todayXp: number;
  level: number;
  levelInto: number;
  levelNeed: number;
  streak: number;
  restDays: number;
  doneToday: boolean;
  week: { date: string; state: DayState }[];
  badges: { id: string; name: string; how: string; earned?: string }[];
}

export function summarizeProgress(progress: SavedProgress, studyLogs: StudyLog[], now = new Date()): ProgressSummary {
  const s = computeStreak(activeDays(progress, studyLogs), now);
  const lvl = levelFor(progress.xp);
  return {
    xp: progress.xp,
    todayXp: progress.days[isoDate(now)] ?? 0,
    level: lvl.level,
    levelInto: lvl.into,
    levelNeed: lvl.need,
    streak: s.streak,
    restDays: s.restDays,
    doneToday: s.doneToday,
    week: s.week,
    badges: BADGES.map((b) => ({ id: b.id, name: b.name, how: b.how, ...(progress.badges[b.id] ? { earned: progress.badges[b.id] } : {}) })),
  };
}
