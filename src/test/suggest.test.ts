import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { parseSuggestions, pickSources, suggestTasks } from "../engine/suggest";
import { getCourseInfo, setSyllabus } from "../engine/courseInfo";
import { MessagesClient } from "../engine/claude";

test("parses a task list and drops malformed entries", () => {
  const reply = `Here you go:
[
  {"title": "Problem set 1", "dueDate": "2027-01-20", "dueTime": "23:59", "notes": "Week 2"},
  {"title": "Read chapter 3", "dueDate": null},
  {"title": "Bad date", "dueDate": "Jan 20", "dueTime": "23:59"},
  {"title": "   "},
  "not an object"
]`;
  assert.deepEqual(parseSuggestions(reply), [
    { title: "Problem set 1", dueDate: "2027-01-20", dueTime: "23:59", notes: "Week 2" },
    { title: "Read chapter 3", dueDate: null },
    { title: "Bad date", dueDate: null },
  ]);
  assert.throws(() => parseSuggestions("Sorry, I can't."), /didn't return/);
});

test("sends the syllabus first and skips files past the size cap", () => {
  const docs = [
    { fileName: "notes.pdf", text: "x".repeat(60), isSyllabus: false },
    { fileName: "syllabus.pdf", text: "y".repeat(50), isSyllabus: true },
    { fileName: "empty.pdf", text: "  ", isSyllabus: false },
  ];
  const { used, skipped } = pickSources(docs, 100);
  assert.deepEqual(used.map((d) => d.fileName), ["syllabus.pdf"]);
  assert.deepEqual(skipped, ["notes.pdf"]);
});

test("asks Claude once with the course material and existing homework", async () => {
  const calls: any[] = [];
  const fake: MessagesClient = {
    messages: {
      async create(params) {
        calls.push(params);
        return { content: [{ type: "text", text: '[{"title":"Lab 2 prelab","dueDate":"2027-01-27"}]' }] };
      },
    },
  };
  const result = await suggestTasks({
    courseName: "ECE 7400",
    docs: [{ fileName: "syllabus.pdf", text: "Week 3: Lab 2 prelab due Jan 27", isSyllabus: true }],
    existingTitles: ["Problem set 1"],
    today: "2027-01-10",
    client: fake,
  });
  assert.deepEqual(result.tasks, [{ title: "Lab 2 prelab", dueDate: "2027-01-27" }]);
  assert.deepEqual(result.usedFiles, ["syllabus.pdf"]);
  assert.equal(calls.length, 1);
  const msg: string = calls[0].messages[0].content;
  assert.ok(msg.includes('role="syllabus"'));
  assert.ok(msg.includes("- Problem set 1"));
  assert.ok(msg.includes("Today's date: 2027-01-10"));
  assert.match(calls[0].system, /ONLY what the documents say/);
});

test("remembers which PDF is the syllabus", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bella-info-"));
  assert.deepEqual(await getCourseInfo(dir), {});
  await fs.writeFile(path.join(dir, "ECE7400-outline.pdf"), "x"); // the marked file has to exist
  await setSyllabus(dir, "ECE7400-outline.pdf");
  assert.equal((await getCourseInfo(dir)).syllabus, "ECE7400-outline.pdf");
  await setSyllabus(dir, null);
  assert.equal((await getCourseInfo(dir)).syllabus, undefined);
});
