import { ipcMain } from "electron";
import { IPC, SuggestResult } from "../../shared/types";
import { courseDir } from "../config";
import { failure } from "./context";
import { listDocuments } from "../../engine/course";
import { getCourseInfo } from "../../engine/courseInfo";
import { getDocumentText } from "../../engine/cache";
import { listHomework } from "../../engine/homework";
import { isoDate } from "../../engine/study";
import { SourceDoc, suggestTasks } from "../../engine/suggest";

/** Suggest tasks: reads the syllabus and course PDFs and asks Claude for homework to add. */
export function registerSuggestIpc() {
  ipcMain.handle(IPC.suggestTasks, async (_e, course: string): Promise<SuggestResult> => {
    try {
      const dir = courseDir(course);
      const [info, files, homework] = await Promise.all([getCourseInfo(dir), listDocuments(dir), listHomework(dir)]);
      if (files.length === 0) throw new Error("Add some course files (PDFs, slides, notes...) first.");
      const docs: SourceDoc[] = [];
      const unreadable: string[] = [];
      for (const fileName of files) {
        try {
          const { text } = await getDocumentText(dir, fileName);
          docs.push({ fileName, text, isSyllabus: fileName === info.syllabus });
        } catch {
          unreadable.push(fileName); // one damaged file shouldn't stop the rest
        }
      }
      const result = await suggestTasks({
        courseName: course,
        docs,
        existingTitles: homework.map((h) => h.title),
        today: isoDate(new Date()),
      });
      return { ok: true, ...result, skippedFiles: [...result.skippedFiles, ...unreadable] };
    } catch (err) {
      return failure(err);
    }
  });
}
