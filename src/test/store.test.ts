import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { courseData, DATA_DIR_NAME } from "../engine/store";
import { addHomework, listHomework, updateHomework } from "../engine/homework";

test("stores course data by key in the hidden .bella folder", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bella-store-"));
  const data = courseData(dir);
  assert.deepEqual(await data.read("homework", []), []);
  await data.write("homework", [{ a: 1 }]);
  await data.write("text/Lectures/week1.pdf", { text: "x" }, { compact: true });
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir, DATA_DIR_NAME, "homework.json"), "utf8")), [{ a: 1 }]);
  assert.equal(await fs.readFile(path.join(dir, DATA_DIR_NAME, "text", "Lectures", "week1.pdf.json"), "utf8"), '{"text":"x"}');
  await data.remove("homework");
  assert.deepEqual(await data.read("homework", "gone"), "gone");
  for (const bad of ["../escape", "a//b", "", "a/./b"]) assert.throws(() => data.read(bad, null), /Bad data key/);
});

test("runs changes to the same key one after another, so none get lost", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bella-race-"));
  const data = courseData(dir);
  await Promise.all(Array.from({ length: 20 }, (_, i) => data.update<number[]>("list", [], (xs) => [...xs, i])));
  assert.equal((await data.read<number[]>("list", [])).length, 20);

  // The real case: adding and ticking homework quickly.
  const items = await Promise.all(Array.from({ length: 8 }, (_, i) => addHomework(dir, { title: `PS${i}`, dueDate: "2026-12-10" })));
  await Promise.all(items.map((h) => updateHomework(dir, h.id, { done: true })));
  const saved = await listHomework(dir);
  assert.equal(saved.length, 8);
  assert.ok(saved.every((h) => h.done));
});

test("saves nothing when a change throws", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bella-throw-"));
  const data = courseData(dir);
  await data.write("k", { v: 1 });
  await assert.rejects(data.update("k", {}, () => { throw new Error("nope"); }), /nope/);
  assert.deepEqual(await data.read("k", {}), { v: 1 });
});
