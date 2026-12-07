import { courseData } from "./store";

/**
 * The course chat, saved under the "course-chat" key (.bella/course-chat.json),
 * so it stays with the course folder like the cache and homework.
 * (Older versions kept one chat per file in .bella/chats/; those are left alone.)
 */
export interface SavedMessage {
  role: "user" | "bella" | "error";
  text: string;
  at: string;
}

const KEY = "course-chat";

export function loadCourseChat(courseDir: string): Promise<SavedMessage[]> {
  return courseData(courseDir).read<SavedMessage[]>(KEY, []);
}

export function appendCourseChat(courseDir: string, messages: Omit<SavedMessage, "at">[]): Promise<SavedMessage[]> {
  const at = new Date().toISOString();
  return courseData(courseDir).update<SavedMessage[]>(KEY, [], (history) => [...history, ...messages.map((m) => ({ ...m, at }))]);
}

export function clearCourseChat(courseDir: string): Promise<void> {
  return courseData(courseDir).remove(KEY);
}
