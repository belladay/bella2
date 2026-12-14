import { listCourseFiles } from "./course";
import { isDocument } from "./extract";
import { getDocumentText } from "./cache";
import { getCourseInfo } from "./courseInfo";
import type { CourseDoc } from "./courseAsk";

/**
 * Text of every readable document in a course, plus all file names. Used by the
 * chat, flashcards and the CLI. A file that can't be read is skipped (the Files
 * list already flags it); `onFile` hears about each one, for logging.
 */
export async function loadCourseDocs(
  courseDir: string,
  onFile?: (fileName: string, result: { chars: number; fromCache: boolean } | { error: string }) => void
): Promise<{ docs: CourseDoc[]; readable: string[]; unreadable: string[] }> {
  const { readable, unreadable } = await listCourseFiles(courseDir);
  const docs: CourseDoc[] = [];
  for (const fileName of readable.filter(isDocument)) {
    try {
      const { text, fromCache } = await getDocumentText(courseDir, fileName);
      docs.push({ fileName, text });
      onFile?.(fileName, { chars: text.length, fromCache });
    } catch (err) {
      onFile?.(fileName, { error: err instanceof Error ? err.message : String(err) });
    }
  }
  return { docs, readable, unreadable };
}

/** The syllabus in use and its text, for features that read it (details, topics). */
export async function readSyllabus(courseDir: string): Promise<{ syllabus: string; text: string }> {
  const { syllabus } = await getCourseInfo(courseDir);
  if (!syllabus) throw new Error('Mark a syllabus in Files first (or add one named like "syllabus" or "course outline").');
  const { text } = await getDocumentText(courseDir, syllabus);
  return { syllabus, text };
}
