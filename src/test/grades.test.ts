import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import {
  addAssessment,
  deleteAssessment,
  loadGrades,
  setTarget,
  summarize,
  updateAssessment,
} from "../engine/grades";

const close = (a: number | null, b: number) => assert.ok(a !== null && Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test("works out the current grade and what's needed for a target", () => {
  const s = summarize({
    target: 80,
    assessments: [
      { id: "1", name: "A1", weight: 10, score: 9, outOf: 10, createdAt: "" }, // 9 points
      { id: "2", name: "Midterm", weight: 30, score: 70, outOf: 100, createdAt: "" }, // 21 points
      { id: "3", name: "Final", weight: 60, createdAt: "" },
    ],
  });
  close(s.current, 75); // 30 earned of 40 marked
  close(s.earned, 30);
  assert.equal(s.gradedWeight, 40);
  assert.equal(s.remainingWeight, 60);
  close(s.neededForTarget, (80 - 30) / 60 * 100); // 83.33%
});

test("no marks means no current grade", () => {
  const s = summarize({ assessments: [{ id: "1", name: "Final", weight: 100, createdAt: "" }] });
  assert.equal(s.current, null);
  assert.equal(s.neededForTarget, null);
});

test("adds, marks, edits feedback and deletes assessments", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bella-grades-"));
  const a1 = await addAssessment(dir, { name: "Assignment 1", weight: 10, score: 18, outOf: 20 });
  const mid = await addAssessment(dir, { name: "Midterm", weight: 30 });
  await setTarget(dir, 85);

  await updateAssessment(dir, mid.id, { score: 41, outOf: 50, feedback: "Lost marks on Q3 deadlock question" });
  let g = await loadGrades(dir);
  assert.equal(g.target, 85);
  const m = g.assessments.find((a) => a.id === mid.id)!;
  assert.equal(m.score, 41);
  assert.equal(m.feedback, "Lost marks on Q3 deadlock question");
  close(summarize(g).current, ((10 * 0.9 + 30 * 0.82) / 40) * 100);

  await updateAssessment(dir, mid.id, { score: null });
  g = await loadGrades(dir);
  assert.equal(g.assessments.find((a) => a.id === mid.id)!.score, undefined);

  await deleteAssessment(dir, a1.id);
  assert.deepEqual((await loadGrades(dir)).assessments.map((a) => a.name), ["Midterm"]);

  await assert.rejects(addAssessment(dir, { name: "x", weight: 120 }), /Weight/);
  await assert.rejects(addAssessment(dir, { name: "x", weight: 10, score: 5, outOf: 0 }), /Out of/);
  await assert.rejects(addAssessment(dir, { name: " ", weight: 10 }), /name/);
});
