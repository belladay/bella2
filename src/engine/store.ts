import fs from "fs/promises";
import path from "path";
import crypto from "crypto";

/**
 * Where Bella keeps its data.
 *
 * Course data (homework, grades, chats, extracted text...) goes through
 * `courseData(courseDir)`, a small key/value store per course. Today each key is
 * a JSON file in the course's hidden .bella folder, so the data moves with the
 * folder and there's no database. To switch to a local database later, write
 * another `CourseData` implementation (e.g. SQLite with one row per course+key)
 * and return it from `courseData()`; nothing else needs to change.
 *
 * `readJson` / `writeJson` are the raw file helpers, also used for app settings.
 */

export const DATA_DIR_NAME = ".bella";

export interface WriteOptions {
  /** Save without indentation (for big values like extracted text). */
  compact?: boolean;
}

/** A course's data, by key. Keys are short names like "homework", or paths like "text/Lectures/week1.pdf". */
export interface CourseData {
  /** The saved value, or `fallback` if there's none (or it can't be read). */
  read<T>(key: string, fallback: T): Promise<T>;
  write(key: string, value: unknown, opts?: WriteOptions): Promise<void>;
  /**
   * Read, change and save one key as a single step: changes to the same key run
   * one after another, so two quick edits can't overwrite each other. `change`
   * can return a new value or edit the one it's given. If it throws, nothing is saved.
   */
  update<T>(key: string, fallback: T, change: (current: T) => T | void | Promise<T | void>, opts?: WriteOptions): Promise<T>;
  remove(key: string): Promise<void>;
}

/** The data store for one course folder. */
export function courseData(courseDir: string): CourseData {
  return new JsonCourseData(courseDir);
}

/** JSON implementation: each key is <course>/.bella/<key>.json. */
class JsonCourseData implements CourseData {
  constructor(private courseDir: string) {}

  private file(key: string): string {
    const parts = key.split("/");
    if (parts.some((p) => !p || p === "." || p === "..")) throw new Error(`Bad data key "${key}"`);
    parts[parts.length - 1] += ".json";
    return path.join(this.courseDir, DATA_DIR_NAME, ...parts);
  }

  read<T>(key: string, fallback: T): Promise<T> {
    return readJson(this.file(key), fallback);
  }

  write(key: string, value: unknown, opts?: WriteOptions): Promise<void> {
    const file = this.file(key);
    return queued(file, () => writeJson(file, value, opts));
  }

  update<T>(key: string, fallback: T, change: (current: T) => T | void | Promise<T | void>, opts?: WriteOptions): Promise<T> {
    const file = this.file(key);
    return queued(file, async () => {
      const current = await readJson(file, fallback);
      const next = (await change(current)) ?? current;
      await writeJson(file, next, opts);
      return next as T;
    });
  }

  remove(key: string): Promise<void> {
    const file = this.file(key);
    return queued(file, () => fs.rm(file, { force: true }));
  }
}

// One queue per file, so read-change-write steps on the same file never overlap.
const queues = new Map<string, Promise<unknown>>();
function queued<T>(file: string, run: () => Promise<T>): Promise<T> {
  const next = (queues.get(file) ?? Promise.resolve()).then(run, run);
  const settled = next.catch(() => {});
  queues.set(file, settled);
  void settled.then(() => queues.get(file) === settled && queues.delete(file));
  return next;
}

/** Reads a JSON file, or returns `fallback` if it's missing or unreadable. */
export async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}

/**
 * Writes a JSON file safely: writes a temp file first, then renames it over the
 * real one, so a crash mid-write can't leave a half-written file. The temp name
 * is unique so two saves at once can't trip over each other.
 */
export async function writeJson(file: string, data: unknown, opts: WriteOptions = {}): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, opts.compact ? undefined : 2));
  try {
    await fs.rename(tmp, file);
  } catch (err) {
    await fs.rm(tmp, { force: true });
    throw err;
  }
}
