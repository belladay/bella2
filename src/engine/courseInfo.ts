import fs from "fs/promises";
import path from "path";
import { CACHE_DIR_NAME } from "./cache";

/** Per-course settings, saved at <course>/.bella/course.json. */
export interface CourseInfo {
  /** File name of the PDF marked as this course's syllabus. */
  syllabus?: string;
}

function infoPath(courseDir: string): string {
  return path.join(courseDir, CACHE_DIR_NAME, "course.json");
}

export async function getCourseInfo(courseDir: string): Promise<CourseInfo> {
  try {
    return JSON.parse(await fs.readFile(infoPath(courseDir), "utf8")) as CourseInfo;
  } catch {
    return {};
  }
}

export async function setSyllabus(courseDir: string, fileName: string | null): Promise<CourseInfo> {
  const info = await getCourseInfo(courseDir);
  if (fileName) info.syllabus = path.basename(fileName);
  else delete info.syllabus;
  const file = infoPath(courseDir);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(info, null, 2));
  return info;
}
