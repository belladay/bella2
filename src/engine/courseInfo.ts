import path from "path";
import { dataPath, readJson, writeJson } from "./store";

/** Per-course settings, saved at <course>/.bella/course.json. */
export interface CourseInfo {
  /** File name of the PDF marked as this course's syllabus. */
  syllabus?: string;
}

function infoPath(courseDir: string): string {
  return dataPath(courseDir, "course.json");
}

export async function getCourseInfo(courseDir: string): Promise<CourseInfo> {
  return readJson<CourseInfo>(infoPath(courseDir), {});
}

export async function setSyllabus(courseDir: string, fileName: string | null): Promise<CourseInfo> {
  const info = await getCourseInfo(courseDir);
  if (fileName) info.syllabus = path.basename(fileName);
  else delete info.syllabus;
  await writeJson(infoPath(courseDir), info);
  return info;
}
