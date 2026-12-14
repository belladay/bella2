import { ipcMain } from "electron";
import { IPC } from "../../shared/types";
import { courseDir, getCoursesRoot } from "../config";
import { IpcContext } from "./context";
import { awardAndNotify } from "./progress";
import {
  addHomework,
  deleteHomework,
  HomeworkPatch,
  listAllHomework,
  listHomework,
  NewHomework,
  NO_COURSE,
  updateHomework,
} from "../../engine/homework";

/** Where a course's homework lives; items with no course live in the courses folder itself. */
function homeworkDir(course: string): string {
  return course === NO_COURSE ? getCoursesRoot() : courseDir(course);
}

export function registerHomeworkIpc(ctx: IpcContext) {
  ipcMain.handle(IPC.homeworkList, (_e, course: string) => listHomework(homeworkDir(course)));
  ipcMain.handle(IPC.homeworkAll, () => listAllHomework(getCoursesRoot()));
  ipcMain.handle(IPC.homeworkAdd, (_e, course: string, input: NewHomework) => addHomework(homeworkDir(course), input));
  ipcMain.handle(IPC.homeworkUpdate, async (_e, course: string, id: string, patch: HomeworkPatch) => {
    const dir = homeworkDir(course);
    const wasDone = patch.done === undefined ? undefined : (await listHomework(dir)).find((h) => h.id === id)?.done;
    const item = await updateHomework(dir, id, patch);
    // Ticking something off earns XP; unticking takes it back.
    if (wasDone !== undefined && wasDone !== item.done) awardAndNotify(ctx, "homework", item.done ? 1 : -1);
    return item;
  });
  ipcMain.handle(IPC.homeworkDelete, (_e, course: string, id: string) => deleteHomework(homeworkDir(course), id));
}
