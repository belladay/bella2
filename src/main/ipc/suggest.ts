import { ipcMain } from "electron";
import { IPC, SuggestResult } from "../../shared/types";
import { courseDir } from "../config";
import { failure } from "./context";
import { listPdfs } from "../../engine/course";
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
      const [info, pdfs, homework] = await Promise.all([getCourseInfo(dir), listPdfs(dir), listHomework(dir)]);
      if (pdfs.length === 0) throw new Error("Add some PDFs to this course first.");
      const docs: SourceDoc[] = [];
      for (const fileName of pdfs) {
        const { text } = await getDocumentText(dir, fileName);
        docs.push({ fileName, text, isSyllabus: fileName === info.syllabus });
      }
      const result = await suggestTasks({
        courseName: course,
        docs,
        existingTitles: homework.map((h) => h.title),
        today: isoDate(new Date()),
      });
      return { ok: true, ...result };
    } catch (err) {
      return failure(err);
    }
  });
}
