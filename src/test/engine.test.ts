import test from "node:test";
import assert from "node:assert/strict";
import path from "path";
import { extractPdfText } from "../engine/pdf";
import { listDocuments, resolveMaterial } from "../engine/course";
import { askAboutCourse } from "../engine/courseAsk";

const SAMPLE_COURSE = path.join(__dirname, "..", "..", "samples", "ECE-1000");
const SAMPLE_PDF = "lecture-03-flip-flops.pdf";

test("finds the PDF in the sample course folder", async () => {
  assert.deepEqual(await listDocuments(SAMPLE_COURSE), [SAMPLE_PDF]);
});

test("extracts text from every page of the sample PDF", async () => {
  const text = await extractPdfText(path.join(SAMPLE_COURSE, SAMPLE_PDF));
  assert.match(text, /the Puffin/);
  assert.match(text, /setup time is 7 ns/);
  assert.match(text, /JK flip-flop toggles/); // page 2
});

test("refuses file names that escape the course folder", () => {
  assert.throws(() => resolveMaterial(SAMPLE_COURSE, "../../package.json"));
});

test("gives a clear error when the API key is missing", async () => {
  const saved = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  try {
    await assert.rejects(
      askAboutCourse({ courseName: "X", docs: [{ fileName: "a.pdf", text: "x" }], allFiles: ["a.pdf"], question: "q" }),
      /No Anthropic API key/
    );
  } finally {
    if (saved !== undefined) process.env.ANTHROPIC_API_KEY = saved;
  }
});
