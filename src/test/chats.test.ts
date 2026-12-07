import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { appendCourseChat, clearCourseChat, loadCourseChat } from "../engine/chats";

test("saves, reloads and clears the course chat", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bella-chat-"));
  assert.deepEqual(await loadCourseChat(dir), []);
  await appendCourseChat(dir, [
    { role: "user", text: "What is a monitor?" },
    { role: "bella", text: "A lock plus condition variables. (Lectures/week3.pdf)" },
  ]);
  await appendCourseChat(dir, [{ role: "user", text: "Follow-up" }]);
  const chat = await loadCourseChat(dir);
  assert.deepEqual(chat.map((m) => m.text), ["What is a monitor?", "A lock plus condition variables. (Lectures/week3.pdf)", "Follow-up"]);
  assert.ok(chat.every((m) => typeof m.at === "string"));
  await clearCourseChat(dir);
  assert.deepEqual(await loadCourseChat(dir), []);
});
