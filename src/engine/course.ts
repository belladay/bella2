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

/** Lists course folders (direct subfolders) inside the courses root, skipping hidden ones. */
export async function listCourses(coursesRoot: string): Promise<string[]> {
  await fs.mkdir(coursesRoot, { recursive: true });
  const entries = await fs.readdir(coursesRoot, { withFileTypes: true });
  return entries
    .filter((e) => e.isDirectory() && !e.name.startsWith("."))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));
}

export function resolvePdf(courseDir: string, fileName: string): string {
  // Keep lookups inside the course folder.
  const full = path.resolve(courseDir, fileName);
  if (path.dirname(full) !== path.resolve(courseDir)) {
    throw new Error(`"${fileName}" is not a file in this course folder`);
  }
  return full;
}
