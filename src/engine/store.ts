import fs from "fs/promises";
import path from "path";
import crypto from "crypto";

/**
 * Small JSON file store. Every course keeps its data in a hidden .bella folder
 * inside the course folder (homework, grades, chats, extracted PDF text...), so
 * the data moves with the folder. No database.
 */
export const DATA_DIR_NAME = ".bella";

/** Path to a file inside a course's .bella folder, e.g. dataPath(dir, "grades.json"). */
export function dataPath(courseDir: string, ...parts: string[]): string {
  return path.join(courseDir, DATA_DIR_NAME, ...parts);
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
export async function writeJson(file: string, data: unknown, opts: { pretty?: boolean } = {}): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, opts.pretty === false ? undefined : 2));
  try {
    await fs.rename(tmp, file);
  } catch (err) {
    await fs.rm(tmp, { force: true });
    throw err;
  }
}
