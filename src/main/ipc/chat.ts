import { ipcMain } from "electron";
import { AskResult, IPC } from "../../shared/types";
import { courseDir } from "../config";
import { loadImageForClaude } from "../images";
import { failure, IpcContext } from "./context";
import { isImage, listCourseFiles, resolveMaterial } from "../../engine/course";
import { isDocument } from "../../engine/extract";
import { getDocumentText } from "../../engine/cache";
import { askAboutCourse, CourseDoc, HISTORY_TURNS } from "../../engine/courseAsk";
import { appendCourseChat, clearCourseChat, loadCourseChat } from "../../engine/chats";

/** The course chat: every question searches all of the course's files. */
export function registerChatIpc(ctx: IpcContext) {
  ipcMain.handle(
    IPC.ask,
    async (_e, course: string, question: string, focusFile: string | null): Promise<AskResult> => {
      const dir = courseDir(course);
      let result: AskResult;
      try {
        const { readable, unreadable } = await listCourseFiles(dir);
        const docs: CourseDoc[] = [];
        for (const fileName of readable.filter(isDocument)) {
          // A file that can't be read is already flagged in the Files list; skip it here.
          const doc = await getDocumentText(dir, fileName).catch(() => null);
          if (doc) docs.push({ fileName, text: doc.text });
        }
        const focus = focusFile && readable.includes(focusFile) ? focusFile : null;
        const image = focus && isImage(focus) ? loadImageForClaude(resolveMaterial(dir, focus)) : undefined;
        const history = (await loadCourseChat(dir))
          .filter((m): m is typeof m & { role: "user" | "bella" } => m.role !== "error")
          .slice(-HISTORY_TURNS)
          .map((m) => ({ role: m.role, text: m.text }));
        const answer = await askAboutCourse({
          courseName: course,
          docs,
          allFiles: [...readable, ...unreadable],
          question,
          history,
          focusFile: focus,
          image,
        });
        result = { ok: true, answer };
        ctx.tracker.recordQuestion(course);
      } catch (err) {
        result = failure(err);
      }
      // Save answered questions so they're there next time the app opens.
      // Errors (like a missing key) are shown but not saved.
      if (result.ok) {
        await appendCourseChat(dir, [
          { role: "user", text: question },
          { role: "bella", text: result.answer || "" },
        ]).catch((err) => console.warn("Could not save chat:", err));
      }
      return result;
    }
  );

  ipcMain.handle(IPC.chatLoad, (_e, course: string) => loadCourseChat(courseDir(course)));
  ipcMain.handle(IPC.chatClear, (_e, course: string) => clearCourseChat(courseDir(course)));
}
