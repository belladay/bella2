import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { getDocumentText, removeCachedText } from "../engine/cache";
import { DATA_DIR_NAME } from "../engine/store";

const SAMPLE = path.join(__dirname, "..", "..", "samples", "ECE-1000", "lecture-03-flip-flops.pdf");

async function tempCourse(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bella-course-"));
  await fs.copyFile(SAMPLE, path.join(dir, "notes.pdf"));
  return dir;
}

test("extracts once, then serves the text from disk", async () => {
  const dir = await tempCourse();
  const first = await getDocumentText(dir, "notes.pdf");
  assert.equal(first.fromCache, false);
  assert.match(first.text, /the Puffin/);
  await fs.access(path.join(dir, DATA_DIR_NAME, "notes.pdf.json"));

  const second = await getDocumentText(dir, "notes.pdf");
  assert.equal(second.fromCache, true);
  assert.equal(second.text, first.text);
});

test("re-extracts when the PDF is replaced", async () => {
  const dir = await tempCourse();
  await getDocumentText(dir, "notes.pdf");
  const later = new Date(Date.now() + 5000);
  await fs.utimes(path.join(dir, "notes.pdf"), later, later);
  const again = await getDocumentText(dir, "notes.pdf");
  assert.equal(again.fromCache, false);
});

test("removes cached text", async () => {
  const dir = await tempCourse();
  await getDocumentText(dir, "notes.pdf");
  await removeCachedText(dir, "notes.pdf");
  await assert.rejects(fs.access(path.join(dir, DATA_DIR_NAME, "notes.pdf.json")));
});
