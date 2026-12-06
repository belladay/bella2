import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { createCourse, importPdfs, listCourses, listPdfs } from "../engine/course";

const SAMPLE = path.join(__dirname, "..", "..", "samples", "ECE-1000", "lecture-03-flip-flops.pdf");

test("creates courses and rejects bad or duplicate names", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "bella-courses-"));
  assert.equal(await createCourse(root, "  ECE   8400  "), "ECE 8400");
  assert.deepEqual(await listCourses(root), ["ECE 8400"]);
  await assert.rejects(createCourse(root, "ECE 8400"), /already exists/);
  await assert.rejects(createCourse(root, "a/b"), /can't/);
  await assert.rejects(createCourse(root, ".hidden"), /can't/);
  await assert.rejects(createCourse(root, "   "), /name/);
});

test("imports PDFs without overwriting and skips non-PDFs", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "bella-import-"));
  const course = path.join(root, "Physics");
  await fs.mkdir(course);
  const notes = path.join(root, "notes.txt");
  await fs.writeFile(notes, "hi");
  const first = await importPdfs(course, [SAMPLE, notes]);
  const second = await importPdfs(course, [SAMPLE]);
  assert.deepEqual(first, ["lecture-03-flip-flops.pdf"]);
  assert.deepEqual(second, ["lecture-03-flip-flops (2).pdf"]);
  assert.deepEqual(await listPdfs(course), ["lecture-03-flip-flops (2).pdf", "lecture-03-flip-flops.pdf"]);
});
