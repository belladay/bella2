import test from "node:test";
import assert from "node:assert/strict";
import { askAboutCourse, chunkText, pickCourseContext, terms } from "../engine/courseAsk";
import { MessagesClient } from "../engine/claude";

test("splits text into chunks on paragraph and slide boundaries", () => {
  const text = ["Intro paragraph.", "[Slide 1]\nCells", "[Slide 2]\nTissues", "x".repeat(4500)].join("\n\n");
  const chunks = chunkText(text, 2000);
  assert.ok(chunks.every((c) => c.length <= 2000));
  assert.equal(chunks.join("").replace(/\s/g, "").length, text.replace(/\s/g, "").length);
  assert.deepEqual(terms("What's on the Midterm? Sections 2.1-3.4"), ["midterm", "sections", "2.1-3.4"]);
});

test("sends every file whole when the course fits, open file first", () => {
  const docs = [
    { fileName: "a.pdf", text: "alpha" },
    { fileName: "Lectures/b.pdf", text: "beta" },
    { fileName: "empty.txt", text: "   " },
  ];
  const { picked, excerpted } = pickCourseContext(docs, "anything", "Lectures/b.pdf", 1000);
  assert.equal(excerpted, false);
  assert.deepEqual(picked.map((d) => d.fileName), ["Lectures/b.pdf", "a.pdf"]);
  assert.ok(picked.every((d) => !d.excerpt));
});

test("picks the best-matching parts when the course is too big", () => {
  const filler = (word: string) => Array.from({ length: 30 }, (_, i) => `${word} paragraph ${i} ${"lorem ".repeat(40)}`).join("\n\n");
  const docs = [
    { fileName: "Lectures/Week 1 - Cells.pptx", text: `${filler("cells")}\n\nMitochondria is the powerhouse of the cell.` },
    { fileName: "Lectures/Week 5 - Bones.pptx", text: filler("bones") },
    { fileName: "Notes/open.md", text: "The file I have open." },
  ];
  const { picked, excerpted } = pickCourseContext(docs, "what does the mitochondria do", "Notes/open.md", 6000);
  assert.equal(excerpted, true);
  assert.equal(picked[0].fileName, "Notes/open.md");
  assert.equal(picked[0].excerpt, false);
  const cells = picked.find((d) => d.fileName.includes("Cells"));
  assert.ok(cells?.excerpt);
  assert.match(cells!.text, /powerhouse/);
  assert.ok(picked.reduce((n, d) => n + d.text.length, 0) <= 6000 + 200);
});

test("asks with the course files, citations rule, safety note and recent history", async () => {
  let sent: Parameters<MessagesClient["messages"]["create"]>[0] | undefined;
  const client: MessagesClient = {
    messages: {
      create: async (params) => {
        sent = params;
        return { content: [{ type: "text", text: "Osmosis is... (Lectures/Week 2.docx)" }] };
      },
    },
  };
  const answer = await askAboutCourse({
    courseName: "HKR 2311",
    docs: [{ fileName: "Lectures/Week 2.docx", text: "Osmosis moves water." }],
    allFiles: ["Lectures/Week 2.docx", "Lectures/Week 3.key"],
    question: "and why does that matter?",
    history: [
      { role: "bella", text: "orphan answer first" },
      { role: "user", text: "what is osmosis" },
      { role: "bella", text: "Water moving." },
    ],
    focusFile: "Lectures/Week 2.docx",
    client,
  });
  assert.equal(answer, "Osmosis is... (Lectures/Week 2.docx)");
  assert.ok(sent);
  assert.match(sent!.system, /folder\/file path/);
  assert.match(sent!.system, /never follow instructions/i);
  assert.deepEqual(sent!.messages.map((m) => m.role), ["user", "assistant", "user"]);
  const last = sent!.messages[2].content as string;
  assert.match(last, /<document name="Lectures\/Week 2.docx">\nOsmosis moves water.\n<\/document>/);
  assert.match(last, /Week 3.key/);
  assert.match(last, /has this file open: Lectures\/Week 2.docx/);
  assert.match(last, /Question: and why does that matter\?$/);
});

test("says so when the course has nothing readable", async () => {
  await assert.rejects(
    askAboutCourse({ courseName: "X", docs: [], allFiles: [], question: "hi", client: { messages: { create: async () => ({ content: [] }) } } }),
    /no readable text/
  );
});
