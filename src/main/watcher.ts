import chokidar, { FSWatcher } from "chokidar";
import path from "path";
import { getDocumentText, removeCachedText } from "../engine/cache";
import { DATA_DIR_NAME } from "../engine/store";
import { INBOX, isMaterial, MAX_FOLDER_DEPTH } from "../engine/course";
import { isDocument } from "../engine/extract";

/**
 * Watches the courses folder. New or changed PDFs are extracted into the cache
 * right away, deleted PDFs have their cache removed, and the window is told to
 * refresh. `onChange(course)` gets the course name, or null when the list of
 * courses itself changed.
 */
export function watchCourses(
  coursesRoot: string,
  onChange: (course: string | null) => void,
  /** Called when a file lands directly in a course's Inbox (for auto-organize). */
  onInboxFile: (course: string) => void = () => {}
): FSWatcher {
  const pending = new Map<string, NodeJS.Timeout>();
  const notify = (course: string | null) => {
    const key = course ?? "";
    clearTimeout(pending.get(key));
    pending.set(
      key,
      setTimeout(() => {
        pending.delete(key);
        onChange(course);
      }, 250)
    );
  };

  /**
   * Splits a watched path into [course, fileName]. fileName is the path inside the
   * course ("Assessments/midterm.pdf"), or undefined for the course folder itself.
   * Anything under a hidden folder is ignored.
   */
  const parts = (p: string): [string, string | undefined] | null => {
    const rel = path.relative(coursesRoot, p).split(path.sep);
    if (!rel[0] || rel.some((s) => s.startsWith(".") || s === "..")) return null;
    return [rel[0], rel.length > 1 ? rel.slice(1).join("/") : undefined];
  };
  // Documents get their text extracted (and scanned) as soon as they appear.
  const isDoc = (name?: string) => !!name && isDocument(name);
  const isFile = (name?: string) => !!name && isMaterial(name);

  const extract = (course: string, fileName: string) => {
    getDocumentText(path.join(coursesRoot, course), fileName).catch((err) =>
      console.warn(`Could not extract ${course}/${fileName}: ${err instanceof Error ? err.message : err}`)
    );
  };

  const watcher = chokidar.watch(coursesRoot, {
    ignoreInitial: true,
    depth: MAX_FOLDER_DEPTH + 1, // course folder + its subfolders
    ignored: (p) => p.split(path.sep).includes(DATA_DIR_NAME),
    // Wait until a dropped file has finished copying before reading it.
    awaitWriteFinish: { stabilityThreshold: 600, pollInterval: 100 },
  });

  watcher
    .on("add", (p) => {
      const r = parts(p);
      if (r?.[1] && r[1].startsWith(`${INBOX}/`) && !r[1].slice(INBOX.length + 1).includes("/")) onInboxFile(r[0]);
      if (!r || !isFile(r[1])) return;
      notify(r[0]);
      if (isDoc(r[1])) extract(r[0], r[1]!);
    })
    .on("change", (p) => {
      const r = parts(p);
      if (!r || !isDoc(r[1])) return;
      notify(r[0]);
      extract(r[0], r[1]!);
    })
    .on("unlink", (p) => {
      const r = parts(p);
      if (!r || !isFile(r[1])) return;
      notify(r[0]);
      if (isDoc(r[1])) removeCachedText(path.join(coursesRoot, r[0]), r[1]!).catch(() => {});
    })
    // A new or removed course changes the course list; a subfolder changes that course's files.
    .on("addDir", (p) => {
      const r = parts(p);
      if (r) notify(r[1] === undefined ? null : r[0]);
    })
    .on("unlinkDir", (p) => {
      const r = parts(p);
      if (r) notify(r[1] === undefined ? null : r[0]);
    })
    .on("error", (err) => console.warn("Watcher error:", err));

  return watcher;
}
