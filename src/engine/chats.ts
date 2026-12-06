import fs from "fs/promises";
import path from "path";
import { CACHE_DIR_NAME } from "./cache";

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
  return path.join(courseDir, CACHE_DIR_NAME, "chats", `${path.basename(fileName)}.json`);
}

export async function loadChat(courseDir: string, fileName: string): Promise<SavedMessage[]> {
  try {
    return JSON.parse(await fs.readFile(chatPath(courseDir, fileName), "utf8")) as SavedMessage[];
  } catch {
    return [];
  }
}

export async function appendChat(
  courseDir: string,
  fileName: string,
  messages: Omit<SavedMessage, "at">[]
): Promise<SavedMessage[]> {
  const history = await loadChat(courseDir, fileName);
  const at = new Date().toISOString();
  history.push(...messages.map((m) => ({ ...m, at })));
  const file = chatPath(courseDir, fileName);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(history, null, 2));
  await fs.rename(tmp, file);
  return history;
}

export async function clearChat(courseDir: string, fileName: string): Promise<void> {
  await fs.rm(chatPath(courseDir, fileName), { force: true });
}
