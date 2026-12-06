import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { appendChat, clearChat, loadChat } from "../engine/chats";

test("saves, reloads and clears chat history per file", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bella-chat-"));
  assert.deepEqual(await loadChat(dir, "a.pdf"), []);

  await appendChat(dir, "a.pdf", [
    { role: "user", text: "What is a monitor?" },
    { role: "bella", text: "A lock plus condition variables." },
  ]);
  await appendChat(dir, "b.pdf", [{ role: "user", text: "Other file" }]);
  await appendChat(dir, "a.pdf", [{ role: "user", text: "Follow-up" }]);

  const a = await loadChat(dir, "a.pdf");
  assert.deepEqual(a.map((m) => m.text), ["What is a monitor?", "A lock plus condition variables.", "Follow-up"]);
  assert.ok(a.every((m) => typeof m.at === "string"));
  assert.equal((await loadChat(dir, "b.pdf")).length, 1);

  await clearChat(dir, "a.pdf");
  assert.deepEqual(await loadChat(dir, "a.pdf"), []);
  assert.equal((await loadChat(dir, "b.pdf")).length, 1);
});
