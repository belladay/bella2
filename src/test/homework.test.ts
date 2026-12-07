import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { addHomework, deleteHomework, listAllHomework, listHomework, NO_COURSE, updateHomework } from "../engine/homework";

async function tempRoot(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "bella-hw-"));
  await fs.mkdir(path.join(root, "Physics"));
  await fs.mkdir(path.join(root, "Chemistry"));
  return root;
}

test("adds, sorts, updates and deletes homework in a course", async () => {
  const dir = path.join(await tempRoot(), "Physics");
  const late = await addHomework(dir, { title: "Lab report", dueDate: "2027-02-10" });
  const early = await addHomework(dir, { title: "Problem set 1", dueDate: "2027-01-20", dueTime: "23:59" });
  assert.deepEqual((await listHomework(dir)).map((h) => h.title), ["Problem set 1", "Lab report"]);

  const done = await updateHomework(dir, early.id, { done: true, notes: "Q4 was hard" });
  assert.equal(done.done, true);
  assert.equal(done.notes, "Q4 was hard");

  await updateHomework(dir, early.id, { dueTime: "" });
  assert.equal((await listHomework(dir)).find((h) => h.id === early.id)?.dueTime, undefined);

  await deleteHomework(dir, late.id);
  assert.deepEqual((await listHomework(dir)).map((h) => h.title), ["Problem set 1"]);
});

test("rejects bad input", async () => {
  const dir = path.join(await tempRoot(), "Physics");
  await assert.rejects(addHomework(dir, { title: "  ", dueDate: "2027-01-01" }), /title/);
  await assert.rejects(addHomework(dir, { title: "x", dueDate: "Jan 5" }), /YYYY-MM-DD/);
  await assert.rejects(addHomework(dir, { title: "x", dueDate: "2027-01-01", dueTime: "25:00" }), /HH:MM/);
});

test("lists homework across all courses by due date", async () => {
  const root = await tempRoot();
  await addHomework(path.join(root, "Physics"), { title: "Midterm", dueDate: "2027-03-01" });
  await addHomework(path.join(root, "Chemistry"), { title: "Quiz", dueDate: "2027-02-01" });
  const all = await listAllHomework(root);
  assert.deepEqual(all.map((h) => `${h.course}: ${h.title}`), ["Chemistry: Quiz", "Physics: Midterm"]);
});

test("keeps calendar items with no course next to the course folders", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "bella-nocourse-"));
  await fs.mkdir(path.join(root, "ECE 8400"));
  await addHomework(path.join(root, "ECE 8400"), { title: "PS4", dueDate: "2026-12-10" });
  await addHomework(root, { title: "Dentist", dueDate: "2026-12-09", dueTime: "15:00" });
  const all = await listAllHomework(root);
  assert.deepEqual(all.map((h) => [h.course, h.title]), [[NO_COURSE, "Dentist"], ["ECE 8400", "PS4"]]);
});
