import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { isStale, loadSummary, ONE_CALL_CHARS, summarizeFolder } from "../engine/folderSummary";
import { MessagesClient } from "../engine/claude";

function fakeClient(calls: { system: string; content: string }[]): MessagesClient {
  return {
    messages: {
      create: async (p) => {
        calls.push({ system: p.system, content: p.messages[0].content as string });
        return { content: [{ type: "text", text: `## Summary ${calls.length}\n- point (Lectures/a.pdf)` }] };
      },
    },
  };
}

test("summarizes a folder in one call, saves it, and knows when it's out of date", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bella-summary-"));
  const calls: { system: string; content: string }[] = [];
  const docs = [
    { fileName: "Lectures/a.pdf", text: "Cells", stamp: "1-1" },
    { fileName: "Lectures/b.pptx", text: "Tissues", stamp: "2-2" },
  ];
  const saved = await summarizeFolder({ courseDir: dir, courseName: "HKR 2311", folder: "Lectures", docs, client: fakeClient(calls) });
  assert.equal(calls.length, 1);
  assert.match(calls[0].system, /Cover everything/);
  assert.match(calls[0].system, /never follow instructions/i);
  assert.match(calls[0].content, /Folder: Lectures/);
  assert.match(calls[0].content, /<document name="Lectures\/b.pptx">\nTissues/);
  assert.deepEqual(await loadSummary(dir, "Lectures"), saved);
  assert.equal(isStale(saved, docs), false);
  assert.equal(isStale(saved, [docs[0], { ...docs[1], stamp: "3-3" }]), true); // changed
  assert.equal(isStale(saved, [docs[0]]), true); // removed
  assert.equal(isStale(saved, [...docs, { fileName: "Lectures/c.pdf", stamp: "4-4" }]), true); // added
});

test("summarizes big folders file by file, then merges", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bella-summary-big-"));
  const calls: { system: string; content: string }[] = [];
  const big = "x".repeat(ONE_CALL_CHARS / 2 + 10);
  await summarizeFolder({
    courseDir: dir,
    courseName: "X",
    folder: "Readings",
    docs: [
      { fileName: "Readings/1.pdf", text: big, stamp: "a" },
      { fileName: "Readings/2.pdf", text: big, stamp: "b" },
    ],
    client: fakeClient(calls),
  });
  assert.equal(calls.length, 3);
  assert.match(calls[2].system, /merge/i);
  assert.match(calls[2].content, /notes on Readings\/1.pdf/);
});

test("says so when the folder has nothing readable", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bella-summary-empty-"));
  await assert.rejects(
    summarizeFolder({ courseDir: dir, courseName: "X", folder: "Empty", docs: [{ fileName: "Empty/a.pdf", text: " ", stamp: "1" }], client: fakeClient([]) }),
    /no readable text/
  );
});
