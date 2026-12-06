import fs from "fs/promises";
import path from "path";
import { dataPath, readJson, writeJson } from "./store";

/**
 * Chat history is saved per PDF at <course>/.bella/chats/<file>.json,
 * so it stays with the course folder like the cache and homework.
 */
export interface SavedMessage {
  role: "user" | "bella" | "error";
  text: string;
  at: string;
}

function chatPath(courseDir: string, fileName: string): string {
  return dataPath(courseDir, "chats", `${path.basename(fileName)}.json`);
}

export async function loadChat(courseDir: string, fileName: string): Promise<SavedMessage[]> {
  return readJson<SavedMessage[]>(chatPath(courseDir, fileName), []);
}

export async function appendChat(
  courseDir: string,
  fileName: string,
  messages: Omit<SavedMessage, "at">[]
): Promise<SavedMessage[]> {
  const history = await loadChat(courseDir, fileName);
  const at = new Date().toISOString();
  history.push(...messages.map((m) => ({ ...m, at })));
  await writeJson(chatPath(courseDir, fileName), history);
  return history;
}

export async function clearChat(courseDir: string, fileName: string): Promise<void> {
  await fs.rm(chatPath(courseDir, fileName), { force: true });
}
