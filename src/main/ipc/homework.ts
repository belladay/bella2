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
  updateHomework,
} from "../../engine/homework";

export function registerHomeworkIpc() {
  ipcMain.handle(IPC.homeworkList, (_e, course: string) => listHomework(courseDir(course)));
  ipcMain.handle(IPC.homeworkAll, () => listAllHomework(getCoursesRoot()));
  ipcMain.handle(IPC.homeworkAdd, (_e, course: string, input: NewHomework) =>
    addHomework(courseDir(course), input)
  );
  ipcMain.handle(IPC.homeworkUpdate, (_e, course: string, id: string, patch: HomeworkPatch) =>
    updateHomework(courseDir(course), id, patch)
  );
  ipcMain.handle(IPC.homeworkDelete, (_e, course: string, id: string) => deleteHomework(courseDir(course), id));
}
