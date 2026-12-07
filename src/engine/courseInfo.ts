import path from "path";
import { courseData } from "./store";
import { listDocuments, safeRelPath } from "./course";

/** Per-course settings, saved at <course>/.bella/course.json. */
export interface CourseInfo {
  /** Path of the file the student marked as this course's syllabus. */
  syllabus?: string;
  /** True when the student unmarked the syllabus, so Bella stops guessing one. */
  noSyllabus?: boolean;
}

/** What the window gets: the syllabus in use and whether Bella guessed it. */
export interface ResolvedCourseInfo {
  syllabus?: string;
  syllabusGuessed?: boolean;
}

const KEY = "course";

function loadInfo(courseDir: string): Promise<CourseInfo> {
  return courseData(courseDir).read<CourseInfo>(KEY, {});
}

/** Names that usually mean "this is the syllabus", best first. */
const SYLLABUS_NAMES = [/syllabus/i, /course[\s_-]*outline/i, /course[\s_-]*(info|information|overview)/i, /\boutline\b/i];

/**
 * Picks the most syllabus-like file by name: a better name match wins, then a
 * PDF over other types, then a file closer to the top of the course folder.
 */
export function guessSyllabus(files: string[]): string | undefined {
  let best: { file: string; score: number } | undefined;
  for (const file of files) {
    const name = path.posix.basename(file);
    const rank = SYLLABUS_NAMES.findIndex((re) => re.test(name));
    if (rank === -1) continue;
    const score = (SYLLABUS_NAMES.length - rank) * 100 + (file.toLowerCase().endsWith(".pdf") ? 10 : 0) - file.split("/").length;
    if (!best || score > best.score) best = { file, score };
  }
  return best?.file;
}

/**
 * The course's syllabus: the one the student marked if that file still exists,
 * otherwise Bella's guess from file names (unless the student turned that off).
 */
export async function getCourseInfo(courseDir: string): Promise<ResolvedCourseInfo> {
  const [info, files] = await Promise.all([loadInfo(courseDir), listDocuments(courseDir)]);
  if (info.syllabus && files.includes(info.syllabus)) return { syllabus: info.syllabus };
  if (info.noSyllabus) return {};
  const guess = guessSyllabus(files);
  return guess ? { syllabus: guess, syllabusGuessed: true } : {};
}

/** Marks a file as the syllabus, or (null) says this course has none so Bella stops guessing. */
export async function setSyllabus(courseDir: string, fileName: string | null): Promise<ResolvedCourseInfo> {
  const syllabus = fileName ? safeRelPath(fileName) : null;
  await courseData(courseDir).update<CourseInfo>(KEY, {}, (info) => {
    if (syllabus) {
      info.syllabus = syllabus;
      delete info.noSyllabus;
    } else {
      delete info.syllabus;
      info.noSyllabus = true;
    }
  });
  return getCourseInfo(courseDir);
}
