import { ipcMain } from "electron";
import { IPC } from "../../shared/types";
import { courseDir } from "../config";
import { failure, IpcContext } from "./context";
import { makeFlashcards } from "../../engine/flashcards";
import { loadCourseDocs } from "../../engine/courseDocs";

/** Focus mode: the round timer's study time, and flashcards made from the course files. */
export function registerFocusIpc(ctx: IpcContext) {
  ipcMain.handle(IPC.setFocusCourse, (_e, course: string | null) => {
    if (course) courseDir(course); // throws for an unknown course
    ctx.tracker.setFocusCourse(course);
  });

  ipcMain.handle(IPC.flashcards, async (_e, course: string, topic: string | null) => {
    try {
      const { docs } = await loadCourseDocs(courseDir(course));
      return { ok: true, cards: await makeFlashcards({ courseName: course, docs, topic }) };
    } catch (err) {
      return failure(err);
    }
  });
}
