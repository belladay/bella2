import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { saveScreenshot } from "../engine/screenshots";
import { isMaterial, listMaterials } from "../engine/course";
import { MessagesClient } from "../engine/claude";
import { askAboutCourse } from "../engine/courseAsk";

test("saves pasted screenshots without overwriting and lists them as material", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bella-shot-"));
  const when = new Date(2026, 11, 5, 22, 10, 31);
  const a = await saveScreenshot(dir, new Uint8Array([1, 2, 3]), when);
  const b = await saveScreenshot(dir, new Uint8Array([4]), when);
  assert.equal(a, "Inbox/Screenshot 2026-12-05 at 22.10.31.png");
  assert.equal(b, "Inbox/Screenshot 2026-12-05 at 22.10.31 (2).png");
  await fs.writeFile(path.join(dir, "notes.pdf"), "x");
  await fs.writeFile(path.join(dir, "recording.mov"), "x");
  assert.deepEqual((await listMaterials(dir)).slice().sort(), [a, b, "notes.pdf"].sort());
  assert.ok(isMaterial("photo.JPG"));
  await assert.rejects(saveScreenshot(dir, new Uint8Array([])), /empty/);
});

test("sends the image and question together for image files", async () => {
  const calls: any[] = [];
  const fake: MessagesClient = {
    messages: {
      async create(params) {
        calls.push(params);
        return { content: [{ type: "text", text: "Your midterm mark is 41/50." }] };
      },
    },
  };
  const answer = await askAboutCourse({
    courseName: "ECE 8400",
    docs: [],
    allFiles: ["Screenshot.png"],
    image: { data: "aGVsbG8=", mediaType: "image/png" },
    focusFile: "Screenshot.png",
    question: "What did I get on the midterm?",
    client: fake,
  });
  assert.equal(answer, "Your midterm mark is 41/50.");
  const content = calls[0].messages[0].content;
  assert.equal(content[0].type, "image");
  assert.equal(content[0].source.media_type, "image/png");
  assert.match(content[1].text, /What did I get on the midterm/);
});
