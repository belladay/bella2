import test from "node:test";
import assert from "node:assert/strict";
import path from "path";
import { extractPdfText } from "../engine/pdf";
import { listPdfs, resolveMaterial } from "../engine/course";
import { askAboutDocument, MessagesClient } from "../engine/ask";

const SAMPLE_COURSE = path.join(__dirname, "..", "..", "samples", "ECE-1000");
const SAMPLE_PDF = "lecture-03-flip-flops.pdf";

test("finds the PDF in a course folder", async () => {
  assert.deepEqual(await listPdfs(SAMPLE_COURSE), [SAMPLE_PDF]);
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

test("sends the whole document and the question in one call", async () => {
  const calls: any[] = [];
  const fake: MessagesClient = {
    messages: {
      async create(params) {
        calls.push(params);
        return { content: [{ type: "text", text: "Its setup time is 7 ns." }] };
      },
    },
  };
  const text = await extractPdfText(path.join(SAMPLE_COURSE, SAMPLE_PDF));
  const answer = await askAboutDocument({
    documentText: text,
    fileName: SAMPLE_PDF,
    question: "What is the Puffin's setup time?",
    client: fake,
  });
  assert.equal(answer, "Its setup time is 7 ns.");
  assert.equal(calls.length, 1);
  const msg = calls[0].messages[0].content as string;
  assert.ok(msg.includes(text), "full document text is in the message");
  assert.ok(msg.includes("What is the Puffin's setup time?"));
  assert.match(calls[0].system, /ONLY the course document/);
});

test("gives a clear error when the API key is missing", async () => {
  const saved = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  try {
    await assert.rejects(
      askAboutDocument({ documentText: "x", fileName: "a.pdf", question: "q" }),
      /No Anthropic API key/
    );
  } finally {
    if (saved !== undefined) process.env.ANTHROPIC_API_KEY = saved;
  }
});
