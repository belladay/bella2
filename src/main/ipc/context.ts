import type { BrowserWindow } from "electron";
import type { StudyTracker } from "../tracker";
import { IPC } from "../../shared/types";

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

// Which course + syllabus each background fill has tried, so a failure isn't retried on every open.
const syllabusTried = new Set<string>();

/**
 * Fills something from the syllabus in the background, once per course + syllabus
 * (used by course details and topics when a course is opened). Needs an API key.
 * When it finishes the window is told the course changed, so it reloads.
 */
export function fillFromSyllabusOnce(
  ctx: IpcContext,
  what: string,
  course: string,
  syllabus: string | undefined,
  alreadyFrom: string | undefined,
  fill: () => Promise<unknown>
) {
  const key = `${what}\n${course}\n${syllabus}`;
  if (!syllabus || alreadyFrom === syllabus || !process.env.ANTHROPIC_API_KEY || syllabusTried.has(key)) return;
  syllabusTried.add(key);
  fill()
    .then(() => ctx.getWindow()?.webContents.send(IPC.libraryChanged, course))
    .catch((err) => console.warn(`Couldn't fill ${what} for ${course}:`, err instanceof Error ? err.message : err));
}
