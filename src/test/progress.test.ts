import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { activeDays, award, checkStreakBadges, computeStreak, levelFor, loadProgress, summarizeProgress } from "../engine/progress";
import { isoDate, StudyLog } from "../engine/study";

const tempRoot = () => fs.mkdtemp(path.join(os.tmpdir(), "bella-progress-"));
const day = (today: Date, back: number) => isoDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - back));

test("levels need 100 more XP each", () => {
  assert.deepEqual(levelFor(0), { level: 1, into: 0, need: 100 });
  assert.deepEqual(levelFor(99), { level: 1, into: 99, need: 100 });
  assert.deepEqual(levelFor(100), { level: 2, into: 0, need: 200 });
  assert.deepEqual(levelFor(350), { level: 3, into: 50, need: 300 });
});

test("streaks count days in a row, and today doesn't break it yet", () => {
  const today = new Date(2027, 0, 13, 15); // a Wednesday
  const active = new Set([day(today, 3), day(today, 2), day(today, 1)]);
  let s = computeStreak(active, today);
  assert.equal(s.streak, 3);
  assert.equal(s.doneToday, false);
  active.add(day(today, 0));
  s = computeStreak(active, today);
  assert.equal(s.streak, 4);
  assert.equal(s.week.length, 7);
  assert.deepEqual(s.week.map((d) => d.state), ["active", "active", "active", "active", "open", "open", "open"]);
  // A gap with no rest day banked ends it.
  assert.equal(computeStreak(new Set([day(today, 3), day(today, 1)]), today).streak, 1);
});

test("a week in a row banks a rest day that covers one missed day", () => {
  const today = new Date(2027, 0, 20, 12);
  const active = new Set<string>();
  for (let i = 10; i >= 4; i--) active.add(day(today, i)); // 7 days in a row
  active.add(day(today, 2)); // day 3 back missed, day 1 back missed too
  let s = computeStreak(active, today);
  assert.equal(s.streak, 0); // two misses, only one rest day
  active.add(day(today, 1));
  s = computeStreak(active, today);
  assert.equal(s.streak, 9);
  assert.equal(s.restDays, 0);
});

test("study time or XP makes a day count", () => {
  const p = { xp: 25, days: { "2027-01-01": 25, "2027-01-02": 0 }, counts: { homework: 1, topic: 0, card: 0, round: 0, lateRound: 0 }, badges: {} };
  const logs: StudyLog[] = [{ days: { "2027-01-03": { seconds: 400, questions: 0 } } }, { days: { "2027-01-03": { seconds: 300, questions: 1 }, "2027-01-04": { seconds: 60, questions: 0 } } }];
  assert.deepEqual([...activeDays(p, logs)].sort(), ["2027-01-01", "2027-01-03"]);
});

test("awards XP, takes it back, and unlocks badges once", async () => {
  const root = await tempRoot();
  const now = new Date(2027, 0, 10, 21, 0);
  let r = await award(root, "homework", { now });
  assert.deepEqual(r, { gained: 25, newBadges: ["First one done"] });
  r = await award(root, "homework", { count: -1, now });
  assert.equal(r.gained, -25);
  assert.deepEqual(r.newBadges, []);
  await award(root, "round", { now, count: 3 });
  const saved = await loadProgress(root);
  assert.equal(saved.xp, 60);
  assert.equal(saved.counts.lateRound, 3);
  assert.equal(saved.badges["first-done"], "2027-01-10"); // stays after the untick
  assert.ok(saved.badges["night-owl"]);
  assert.deepEqual(await checkStreakBadges(root, 3, now), ["On a roll"]);
  assert.deepEqual(await checkStreakBadges(root, 3, now), []);
  const sum = summarizeProgress(await loadProgress(root), [], now);
  assert.equal(sum.todayXp, 60);
  assert.equal(sum.streak, 1);
  assert.equal(sum.badges.find((b) => b.id === "streak-3")?.earned, "2027-01-10");
});
