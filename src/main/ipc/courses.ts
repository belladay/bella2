import { dialog, ipcMain, Menu, shell } from "electron";
import fs from "fs/promises";
import { IPC } from "../../shared/types";
import { courseDir, getCoursesRoot } from "../config";
import { createCourse, listCourses, renameCourse } from "../../engine/course";
import { IpcContext } from "./context";
import { getCourseInfo, setSyllabus } from "../../engine/courseInfo";

/** Courses: listing, creating, renaming, trashing, the courses folder, and per-course settings. */
export function registerCourseIpc(ctx: IpcContext) {
  ipcMain.handle(IPC.getCoursesRoot, () => getCoursesRoot());
  ipcMain.handle(IPC.listCourses, () => listCourses(getCoursesRoot()));
  ipcMain.handle(IPC.createCourse, (_e, name: string) => createCourse(getCoursesRoot(), name));

  // Study time is buffered per course name, so save it before a course changes name or goes away.
  const releaseCourse = async () => {
    await ctx.tracker.flush();
    ctx.tracker.setCourse(null);
  };

  ipcMain.handle(IPC.renameCourse, async (_e, oldName: string, newName: string) => {
    courseDir(oldName); // throws for an unknown course
    await releaseCourse();
    return renameCourse(getCoursesRoot(), oldName, newName);
  });

  // Asks first (it's a whole course), then moves the folder to the system Trash so it can be restored.
  // Returns true if it was trashed.
  ipcMain.handle(IPC.trashCourse, async (_e, course: string) => {
    const dir = courseDir(course);
    const opts: Electron.MessageBoxOptions = {
      type: "warning",
      buttons: ["Move to Trash", "Cancel"],
      defaultId: 1,
      cancelId: 1,
      message: `Move "${course}" to the Trash?`,
      detail: "Its files, homework, grades and chats go with it. You can restore it from the Trash.",
    };
    const win = ctx.getWindow();
    const { response } = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts);
    if (response !== 0) return false;
    await releaseCourse();
    await shell.trashItem(dir);
    return true;
  });

  // Native right-click menu for a course. Resolves with what was picked, or null.
  ipcMain.handle(IPC.courseMenu, (_e, course: string) => {
    const dir = courseDir(course);
    return new Promise<"rename" | "trash" | null>((resolve) => {
      let picked = false;
      const pick = (choice: "rename" | "trash") => () => {
        picked = true;
        resolve(choice);
      };
      const menu = Menu.buildFromTemplate([
        { label: "Rename…", click: pick("rename") },
        { label: process.platform === "darwin" ? "Show in Finder" : "Show in Folder", click: () => shell.showItemInFolder(dir) },
        { type: "separator" },
        { label: "Move to Trash…", click: pick("trash") },
      ]);
      const win = ctx.getWindow();
      // The close callback can run before a click is delivered, so give the click a moment.
      menu.popup({ ...(win ? { window: win } : {}), callback: () => setTimeout(() => !picked && resolve(null), 50) });
    });
  });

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
