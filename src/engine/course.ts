import fs from "fs/promises";
import path from "path";

/** Lists the PDF files sitting directly inside a course folder, sorted by name. */
export async function listPdfs(courseDir: string): Promise<string[]> {
  const entries = await fs.readdir(courseDir, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && e.name.toLowerCase().endsWith(".pdf"))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));
}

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

export function imageMediaType(name: string): string | undefined {
  return IMAGE_TYPES[path.extname(name).toLowerCase()];
}

/** PDFs and images are both course material you can chat about. */
export function isMaterial(name: string): boolean {
  return name.toLowerCase().endsWith(".pdf") || isImage(name);
}

/** Lists PDFs and images directly inside a course folder, sorted by name. */
export async function listMaterials(courseDir: string): Promise<string[]> {
  const entries = await fs.readdir(courseDir, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && !e.name.startsWith(".") && isMaterial(e.name))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));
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

/** Full path to a file (PDF or screenshot) in a course folder. Throws for a name that escapes the folder. */
export function resolveMaterial(courseDir: string, fileName: string): string {
  // Keep lookups inside the course folder.
  const full = path.resolve(courseDir, fileName);
  if (path.dirname(full) !== path.resolve(courseDir)) {
    throw new Error(`"${fileName}" is not a file in this course folder`);
  }
  return full;
}

/** Creates a new course folder. Names can't contain slashes or start with a dot. */
export async function createCourse(coursesRoot: string, rawName: string): Promise<string> {
  const name = rawName.trim().replace(/\s+/g, " ");
  if (!name) throw new Error("Give the course a name");
  if (/[\\/:*?"<>|]/.test(name) || name.startsWith(".")) {
    throw new Error('Course names can\'t start with "." or contain / \\ : * ? " < > |');
  }
  const dir = path.join(coursesRoot, name);
  try {
    await fs.mkdir(dir);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "EEXIST") throw new Error(`"${name}" already exists`);
    throw err;
  }
  return name;
}

/** Picks a file name that doesn't clash: notes.pdf, notes (2).pdf, notes (3).pdf, ... */
async function uniqueName(dir: string, fileName: string): Promise<string> {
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

/** Copies PDFs into a course folder and returns the names they were saved under. */
export async function importPdfs(courseDir: string, sourcePaths: string[]): Promise<string[]> {
  const saved: string[] = [];
  for (const src of sourcePaths) {
    if (!src.toLowerCase().endsWith(".pdf")) continue;
    const stat = await fs.stat(src);
    if (!stat.isFile()) continue;
    const name = await uniqueName(courseDir, path.basename(src));
    await fs.copyFile(src, path.join(courseDir, name));
    saved.push(name);
  }
  return saved;
}
