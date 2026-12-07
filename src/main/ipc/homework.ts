import { ipcMain } from "electron";
import { IPC } from "../../shared/types";
import { courseDir, getCoursesRoot } from "../config";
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

export function registerHomeworkIpc() {
  ipcMain.handle(IPC.homeworkList, (_e, course: string) => listHomework(homeworkDir(course)));
  ipcMain.handle(IPC.homeworkAll, () => listAllHomework(getCoursesRoot()));
  ipcMain.handle(IPC.homeworkAdd, (_e, course: string, input: NewHomework) => addHomework(homeworkDir(course), input));
  ipcMain.handle(IPC.homeworkUpdate, (_e, course: string, id: string, patch: HomeworkPatch) =>
    updateHomework(homeworkDir(course), id, patch)
  );
  ipcMain.handle(IPC.homeworkDelete, (_e, course: string, id: string) => deleteHomework(homeworkDir(course), id));
}
