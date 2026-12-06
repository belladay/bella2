import { ipcMain, shell } from "electron";
import fs from "fs/promises";
import { IPC } from "../../shared/types";
import { courseDir, getCoursesRoot } from "../config";
import { createCourse, listCourses } from "../../engine/course";
import { getCourseInfo, setSyllabus } from "../../engine/courseInfo";

/** Courses: listing, creating, the courses folder, and per-course settings. */
export function registerCourseIpc() {
  ipcMain.handle(IPC.getCoursesRoot, () => getCoursesRoot());
  ipcMain.handle(IPC.listCourses, () => listCourses(getCoursesRoot()));
  ipcMain.handle(IPC.createCourse, (_e, name: string) => createCourse(getCoursesRoot(), name));

  ipcMain.handle(IPC.openCoursesFolder, async () => {
    const root = getCoursesRoot();
    await fs.mkdir(root, { recursive: true });
    await shell.openPath(root);
  });

  ipcMain.handle(IPC.courseInfo, (_e, course: string) => getCourseInfo(courseDir(course)));
  ipcMain.handle(IPC.setSyllabus, (_e, course: string, fileName: string | null) =>
    setSyllabus(courseDir(course), fileName)
  );
}
