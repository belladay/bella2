import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { addStudy, loadStudy, summarizeStudy } from "../engine/study";
import { StudyTracker, TICK_SECONDS } from "../main/tracker";

test("adds up study time and questions per day", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bella-study-"));
  await addStudy(dir, "2027-01-10", { seconds: 600 });
  await addStudy(dir, "2027-01-10", { seconds: 300, questions: 2 });
  await addStudy(dir, "2027-01-04", { seconds: 1200 }); // 6 days earlier, still in the week
  await addStudy(dir, "2026-12-01", { seconds: 5000 }); // outside the week
  const s = summarizeStudy(await loadStudy(dir), new Date(2027, 0, 10));
  assert.equal(s.todaySeconds, 900);
  assert.equal(s.weekSeconds, 2100);
  assert.equal(s.totalSeconds, 7100);
  assert.equal(s.weekQuestions, 2);
  assert.equal(s.last7.length, 7);
  assert.deepEqual(s.last7[0], { date: "2027-01-04", seconds: 1200 });
});

test("only counts time while active with a course open", async () => {
  const saved: any[] = [];
  let active = true;
  const tracker = new StudyTracker({
    now: () => new Date(2027, 0, 10, 14, 0),
    isActive: () => active,
    save: async (course, date, add) => void saved.push({ course, date, ...add }),
  });

  tracker.tick(); // no course open: nothing
  tracker.setCourse("Physics");
  tracker.tick();
  tracker.tick();
  active = false;
  tracker.tick(); // idle: nothing
  active = true;
  tracker.setCourse("Chemistry");
  tracker.tick();
  tracker.recordQuestion("Chemistry");
  await tracker.stop();

  const byCourse = Object.fromEntries(saved.map((s) => [s.course, s]));
  assert.equal(byCourse.Physics.seconds, 2 * TICK_SECONDS);
  assert.equal(byCourse.Chemistry.seconds, TICK_SECONDS);
  assert.equal(byCourse.Chemistry.questions, 1);
  assert.equal(byCourse.Physics.date, "2027-01-10");
});

test("a focus round counts even when idle, and wins over the open course", async () => {
  const saved: any[] = [];
  const tracker = new StudyTracker({
    now: () => new Date(2027, 0, 10, 14, 0),
    isActive: () => false,
    save: async (course, date, add) => void saved.push({ course, date, ...add }),
  });
  tracker.setCourse("Physics");
  tracker.setFocusCourse("Biology");
  tracker.tick();
  tracker.tick();
  tracker.setFocusCourse(null);
  tracker.tick(); // idle and no focus round: nothing
  await tracker.stop();
  assert.deepEqual(saved.map((s) => [s.course, s.seconds]), [["Biology", 2 * TICK_SECONDS]]);
});
