import type { BrowserWindow } from "electron";
import type { StudyTracker } from "../tracker";

/** What IPC handlers need from the app besides the engine. */
export interface IpcContext {
  getWindow(): BrowserWindow | null;
  tracker: StudyTracker;
  /** Call after the courses folder changes, so the watcher and window follow it. */
  coursesRootChanged(): void;
  /** Look for unsorted files in every course's Inbox (e.g. after an API key is added). */
  organizeAll(): void;
}

/**
 * The { ok: false, error } shape the window shows for calls that can fail in
 * normal use (like Claude calls with no key or a bad file).
 */
export function failure(err: unknown): { ok: false; error: string } {
  return { ok: false, error: err instanceof Error ? err.message : String(err) };
}
