import { ipcMain } from "electron";
import { AskResult, IPC } from "../../shared/types";
import { courseDir } from "../config";
import { loadImageForClaude } from "../images";
import { failure, IpcContext } from "./context";
import { isImage, resolveMaterial } from "../../engine/course";
import { askAboutCourse, HISTORY_TURNS } from "../../engine/courseAsk";
import { loadCourseDocs } from "../../engine/courseDocs";
import { appendCourseChat, clearCourseChat, loadCourseChat } from "../../engine/chats";
import { markTopicsFromQuestion } from "../../engine/topics";
import { awardAndNotify } from "./progress";

/** The course chat: every question searches all of the course's files. */
export function registerChatIpc(ctx: IpcContext) {
  ipcMain.handle(
    IPC.ask,
    async (_e, course: string, question: string, focusFile: string | null): Promise<AskResult> => {
      const dir = courseDir(course);
      let result: AskResult;
      try {
        const { docs, readable, unreadable } = await loadCourseDocs(dir);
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
        // Asking about a topic marks it studied on the Topics tab (you can untick it there).
        const studied = await markTopicsFromQuestion(dir, question).catch((err) => {
          console.warn("Could not mark topics:", err);
          return 0;
        });
        if (studied) awardAndNotify(ctx, "topic", studied);
      }
      return result;
    }
  );

  ipcMain.handle(IPC.chatLoad, (_e, course: string) => loadCourseChat(courseDir(course)));
  ipcMain.handle(IPC.chatClear, (_e, course: string) => clearCourseChat(courseDir(course)));
}
