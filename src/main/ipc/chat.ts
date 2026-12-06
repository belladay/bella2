import { ipcMain } from "electron";
import { AskResult, IPC } from "../../shared/types";
import { courseDir } from "../config";
import { loadImageForClaude } from "../images";
import { failure, IpcContext } from "./context";
import { isImage, resolveMaterial } from "../../engine/course";
import { getDocumentText } from "../../engine/cache";
import { askAboutDocument, askAboutImage } from "../../engine/ask";
import { appendChat, clearChat, loadChat } from "../../engine/chats";

/** Asking about one file, and that file's saved chat history. */
export function registerChatIpc(ctx: IpcContext) {
  ipcMain.handle(
    IPC.ask,
    async (_e, course: string, fileName: string, question: string): Promise<AskResult> => {
      const dir = courseDir(course);
      let result: AskResult;
      try {
        if (isImage(fileName)) {
          const image = loadImageForClaude(resolveMaterial(dir, fileName));
          const answer = await askAboutImage({ image, fileName, question });
          result = { ok: true, answer };
        } else {
          const { text, fromCache } = await getDocumentText(dir, fileName);
          const answer = await askAboutDocument({ documentText: text, fileName, question });
          result = { ok: true, answer, fromCache };
        }
        ctx.tracker.recordQuestion(course);
      } catch (err) {
        result = failure(err);
      }
      // Save answered questions so they're there next time the app opens.
      // Errors (like a missing key) are shown but not saved.
      if (result.ok) {
        await appendChat(dir, fileName, [
          { role: "user", text: question },
          { role: "bella", text: result.answer || "" },
        ]).catch((err) => console.warn("Could not save chat:", err));
      }
      return result;
    }
  );

  ipcMain.handle(IPC.chatLoad, (_e, course: string, fileName: string) => loadChat(courseDir(course), fileName));
  ipcMain.handle(IPC.chatClear, (_e, course: string, fileName: string) => clearChat(courseDir(course), fileName));
}
