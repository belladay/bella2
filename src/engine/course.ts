import fs from "fs/promises";
import path from "path";
import { isDocument } from "./extract";

const IMAGE_TYPES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
};

export function isImage(name: string): boolean {
  return path.extname(name).toLowerCase() in IMAGE_TYPES;
}

/** Course material Bella can read: documents it can pull text from (see extract.ts) and images. */
export function isMaterial(name: string): boolean {
  return isDocument(name) || isImage(name);
}

/** How many folders deep inside a course to look for files. */
export const MAX_FOLDER_DEPTH = 5;

/**
 * Lists PDFs and images in a course folder and its subfolders. Names are paths
 * relative to the course folder with "/" between folders, e.g. "Assessments/midterm.pdf".
 * Hidden files and folders (like .bella) are skipped. Files directly in the course
 * folder come first, then each folder's files, sorted by name.
 */
export async function listMaterials(courseDir: string): Promise<string[]> {
  return (await listCourseFiles(courseDir)).readable;
}

/** Documents only (no images): what Suggest tasks and whole-course questions read. */
export async function listDocuments(courseDir: string): Promise<string[]> {
  return (await listMaterials(courseDir)).filter(isDocument);
}

/**
 * Every visible file in a course folder and its subfolders, split into ones Bella
 * can read and ones it can't (Keynote files, videos...), so the app can flag those.
 * Same naming and order as listMaterials.
 */
export async function listCourseFiles(courseDir: string): Promise<{ readable: string[]; unreadable: string[] }> {
  const found: string[] = [];
  async function walk(dir: string, prefix: string, depth: number) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      if (e.name.startsWith(".")) continue;
      if (e.isFile()) found.push(prefix + e.name);
      // macOS packages like .key and .pages are folders on disk but files to the user.
      else if (e.isDirectory() && /\.(key|pages|numbers|app)$/i.test(e.name)) found.push(prefix + e.name);
      else if (e.isDirectory() && depth < MAX_FOLDER_DEPTH) await walk(path.join(dir, e.name), `${prefix}${e.name}/`, depth + 1);
    }
  }
  await walk(courseDir, "", 0);
  const folder = (n: string) => (n.includes("/") ? n.slice(0, n.lastIndexOf("/")) : "");
  found.sort((a, b) => folder(a).localeCompare(folder(b)) || a.localeCompare(b));
  return { readable: found.filter(isMaterial), unreadable: found.filter((n) => !isMaterial(n)) };
}

/**
 * Checks a file name from the window (a path relative to the course folder) and
 * returns it tidied with "/" separators. Throws for anything that would leave the
 * course folder or point into a hidden folder like .bella.
 */
export function safeRelPath(fileName: string): string {
  const parts = fileName.split(/[\\/]+/).filter((p) => p && p !== ".");
  if (parts.length === 0 || parts.some((p) => p === ".." || p.startsWith("."))) {
    throw new Error(`"${fileName}" is not a file in this course folder`);
  }
  return parts.join("/");
}

/** Lists course folders (direct subfolders) inside the courses root, skipping hidden ones. */
export async function listCourses(coursesRoot: string): Promise<string[]> {
  await fs.mkdir(coursesRoot, { recursive: true });
  const entries = await fs.readdir(coursesRoot, { withFileTypes: true });
  return entries
    .filter((e) => e.isDirectory() && !e.name.startsWith("."))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));
}

/** Full path to a file (PDF or screenshot) in a course folder or its subfolders. Throws for a name that escapes the folder. */
export function resolveMaterial(courseDir: string, fileName: string): string {
  return path.join(path.resolve(courseDir), ...safeRelPath(fileName).split("/"));
}

/** Tidies a course name and checks it's a safe folder name. Throws a readable error if not. */
function cleanCourseName(rawName: string): string {
  const name = rawName.trim().replace(/\s+/g, " ");
  if (!name) throw new Error("Give the course a name");
  if (/[\\/:*?"<>|]/.test(name) || name.startsWith(".")) {
    throw new Error('Course names can\'t start with "." or contain / \\ : * ? " < > |');
  }
  return name;
}

async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

/**
 * Each course has an Inbox folder: files you add go there first, and Bella sorts
 * them into the course's other folders in the background (see organize.ts).
 */
export const INBOX = "Inbox";

/** Creates a new course folder (with its Inbox). Names can't contain slashes or start with a dot. */
export async function createCourse(coursesRoot: string, rawName: string): Promise<string> {
  const name = cleanCourseName(rawName);
  const dir = path.join(coursesRoot, name);
  try {
    await fs.mkdir(dir);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EEXIST") throw new Error(`"${name}" already exists`);
    throw err;
  }
  await fs.mkdir(path.join(dir, INBOX), { recursive: true });
  return name;
}

/**
 * Renames a course folder (its homework, grades and chats live inside it, so they
 * come along). Returns the new name.
 */
export async function renameCourse(coursesRoot: string, oldName: string, rawNewName: string): Promise<string> {
  const name = cleanCourseName(rawNewName);
  const from = path.join(coursesRoot, oldName);
  if (path.dirname(from) !== path.resolve(coursesRoot) || !(await exists(from))) {
    throw new Error(`"${oldName}" doesn't exist anymore`);
  }
  if (name === oldName) return name;
  // Changing only the capitals is allowed: on macOS that's still the same folder.
  if (name.toLowerCase() !== oldName.toLowerCase() && (await exists(path.join(coursesRoot, name)))) {
    throw new Error(`"${name}" already exists`);
  }
  await fs.rename(from, path.join(coursesRoot, name));
  return name;
}

/** Picks a file name that doesn't clash: notes.pdf, notes (2).pdf, notes (3).pdf, ... */
export async function uniqueName(dir: string, fileName: string): Promise<string> {
  const ext = path.extname(fileName);
  const stem = path.basename(fileName, ext);
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? fileName : `${stem} (${n})${ext}`;
    try {
      await fs.access(path.join(dir, candidate));
    } catch {
      return candidate;
    }
  }
}

/**
 * Copies files Bella can read into the course's Inbox (to be sorted) and returns
 * the paths they were saved under, e.g. "Inbox/notes.pdf".
 */
export async function importFiles(courseDir: string, sourcePaths: string[]): Promise<string[]> {
  const inbox = path.join(courseDir, INBOX);
  await fs.mkdir(inbox, { recursive: true });
  const saved: string[] = [];
  for (const src of sourcePaths) {
    if (!isMaterial(src)) continue;
    const stat = await fs.stat(src);
    if (!stat.isFile()) continue;
    const name = await uniqueName(inbox, path.basename(src));
    await fs.copyFile(src, path.join(inbox, name));
    saved.push(`${INBOX}/${name}`);
  }
  return saved;
}
