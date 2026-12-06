import chokidar, { FSWatcher } from "chokidar";
import path from "path";
import { CACHE_DIR_NAME, getDocumentText, removeCachedText } from "../engine/cache";
import { isMaterial } from "../engine/course";

/**
 * Watches the courses folder. New or changed PDFs are extracted into the cache
 * right away, deleted PDFs have their cache removed, and the window is told to
 * refresh. `onChange(course)` gets the course name, or null when the list of
 * courses itself changed.
 */
export function watchCourses(coursesRoot: string, onChange: (course: string | null) => void): FSWatcher {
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

  /** Splits a watched path into [course, fileName]; fileName is undefined for a course folder. */
  const parts = (p: string): [string, string | undefined] | null => {
    const rel = path.relative(coursesRoot, p).split(path.sep);
    if (rel.length === 1 && rel[0] && !rel[0].startsWith(".")) return [rel[0], undefined];
    if (rel.length === 2 && !rel[0].startsWith(".")) return [rel[0], rel[1]];
    return null;
  };
  const isPdf = (name?: string) => !!name && name.toLowerCase().endsWith(".pdf");
  const isFile = (name?: string) => !!name && isMaterial(name);

  const extract = (course: string, fileName: string) => {
    getDocumentText(path.join(coursesRoot, course), fileName).catch((err) =>
      console.warn(`Could not extract ${course}/${fileName}: ${err instanceof Error ? err.message : err}`)
    );
  };

  const watcher = chokidar.watch(coursesRoot, {
    ignoreInitial: true,
    depth: 1,
    ignored: (p) => p.split(path.sep).includes(CACHE_DIR_NAME),
    // Wait until a dropped file has finished copying before reading it.
    awaitWriteFinish: { stabilityThreshold: 600, pollInterval: 100 },
  });

  watcher
    .on("add", (p) => {
      const r = parts(p);
      if (!r || !isFile(r[1])) return;
      notify(r[0]);
      if (isPdf(r[1])) extract(r[0], r[1]!);
    })
    .on("change", (p) => {
      const r = parts(p);
      if (!r || !isPdf(r[1])) return;
      notify(r[0]);
      extract(r[0], r[1]!);
    })
    .on("unlink", (p) => {
      const r = parts(p);
      if (!r || !isFile(r[1])) return;
      notify(r[0]);
      if (isPdf(r[1])) removeCachedText(path.join(coursesRoot, r[0]), r[1]!).catch(() => {});
    })
    .on("addDir", (p) => {
      const r = parts(p);
      if (r && r[1] === undefined) notify(null);
    })
    .on("unlinkDir", (p) => {
      const r = parts(p);
      if (r && r[1] === undefined) notify(null);
    })
    .on("error", (err) => console.warn("Watcher error:", err));

  return watcher;
}
