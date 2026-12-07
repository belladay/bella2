import path from "path";
import { getCoursesRoot } from "./config";
import { listCourses, isImage } from "../engine/course";
import { isDocument } from "../engine/extract";
import { getDocumentText, removeCachedText } from "../engine/cache";
import { getCourseInfo, setSyllabus } from "../engine/courseInfo";
import { applyOrganizePlan, EXCERPT_CHARS, InboxFile, listFolders, listInbox, MAX_FILES_PER_RUN, Move, planOrganize } from "../engine/organize";

/** Waits this long after the last file lands in an Inbox, so a batch of drops is sorted together. */
const SETTLE_MS = 8000;

export interface OrganizerEvents {
  /** Files were sorted (or put back by undo); the window should refresh and say so. */
  onMoved(course: string, moves: Move[]): void;
}

/**
 * Sorts each course's Inbox in the background with Claude (see engine/organize.ts).
 * Runs only when there's an API key; one run per course at a time.
 */
export function createOrganizer(events: OrganizerEvents) {
  const timers = new Map<string, NodeJS.Timeout>();
  const running = new Set<string>();
  const again = new Set<string>();

  async function run(course: string) {
    if (!process.env.ANTHROPIC_API_KEY) return;
    if (running.has(course)) {
      again.add(course); // more files arrived mid-run; go again afterwards
      return;
    }
    running.add(course);
    try {
      const dir = path.join(getCoursesRoot(), course);
      const names = (await listInbox(dir)).slice(0, MAX_FILES_PER_RUN);
      if (names.length === 0) return;
      const files: InboxFile[] = [];
      for (const name of names) {
        let excerpt = "";
        if (isDocument(name) && !isImage(name)) {
          excerpt = (await getDocumentText(dir, name).catch(() => null))?.text.slice(0, EXCERPT_CHARS) ?? "";
        }
        files.push({ name, excerpt });
      }
      const plan = await planOrganize({ courseName: course, files, folders: await listFolders(dir) });
      const moves = await applyOrganizePlan(dir, plan);
      await afterMoves(dir, moves);
      if (moves.length) events.onMoved(course, moves);
    } catch (err) {
      console.warn(`Couldn't sort the Inbox for ${course}:`, err instanceof Error ? err.message : err);
    } finally {
      running.delete(course);
      if (again.delete(course)) schedule(course);
    }
  }

  /** Sort this course's Inbox soon (resets the wait if more files keep arriving). */
  function schedule(course: string) {
    clearTimeout(timers.get(course));
    timers.set(
      course,
      setTimeout(() => {
        timers.delete(course);
        void run(course);
      }, SETTLE_MS)
    );
  }

  /** Checks every course once (e.g. at launch, or after a key is added). */
  async function scheduleAll() {
    for (const course of await listCourses(getCoursesRoot())) {
      if ((await listInbox(path.join(getCoursesRoot(), course))).length) schedule(course);
    }
  }

  return { schedule, scheduleAll };
}

/**
 * Housekeeping after files move: drop text cached under the old paths (the new
 * paths get read again), and keep the syllabus pointing at the moved file.
 */
export async function afterMoves(dir: string, moves: Move[]) {
  if (moves.length === 0) return;
  const { syllabus } = await getCourseInfo(dir);
  for (const m of moves) {
    await removeCachedText(dir, m.from).catch(() => {});
    if (syllabus === m.from) await setSyllabus(dir, m.to);
  }
}
