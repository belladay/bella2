import { contextBridge, ipcRenderer, webUtils } from "electron";

// Kept in sync with IPC in src/shared/types.ts. A sandboxed preload can only
// require "electron", so the channel names are repeated here.
const IPC = {
  getCoursesRoot: "bella:get-courses-root",
  listCourses: "bella:list-courses",
  listFiles: "bella:list-files",
  ask: "bella:ask",
  openCoursesFolder: "bella:open-courses-folder",
  libraryChanged: "bella:library-changed",
  homeworkList: "bella:homework-list",
  homeworkAll: "bella:homework-all",
  homeworkAdd: "bella:homework-add",
  homeworkUpdate: "bella:homework-update",
  homeworkDelete: "bella:homework-delete",
  chatLoad: "bella:chat-load",
  chatClear: "bella:chat-clear",
  annList: "bella:ann-list",
  annRecent: "bella:ann-recent",
  annAdd: "bella:ann-add",
  annPin: "bella:ann-pin",
  annDelete: "bella:ann-delete",
  courseInfo: "bella:course-info",
  setSyllabus: "bella:set-syllabus",
  suggestTasks: "bella:suggest-tasks",
  createCourse: "bella:create-course",
  pickPdfs: "bella:pick-pdfs",
  importPdfs: "bella:import-pdfs",
  openFile: "bella:open-file",
  trashFile: "bella:trash-file",
  gradesLoad: "bella:grades-load",
  gradesAll: "bella:grades-all",
  gradesAdd: "bella:grades-add",
  gradesUpdate: "bella:grades-update",
  gradesDelete: "bella:grades-delete",
  gradesTarget: "bella:grades-target",
};

contextBridge.exposeInMainWorld("bella", {
  getCoursesRoot: () => ipcRenderer.invoke(IPC.getCoursesRoot),
  listCourses: () => ipcRenderer.invoke(IPC.listCourses),
  listFiles: (course: string) => ipcRenderer.invoke(IPC.listFiles, course),
  ask: (course: string, fileName: string, question: string) =>
    ipcRenderer.invoke(IPC.ask, course, fileName, question),
  openCoursesFolder: () => ipcRenderer.invoke(IPC.openCoursesFolder),
  onLibraryChanged: (callback: (course: string | null) => void) => {
    ipcRenderer.on(IPC.libraryChanged, (_e, course: string | null) => callback(course));
  },
  courseInfo: (course: string) => ipcRenderer.invoke(IPC.courseInfo, course),
  setSyllabus: (course: string, fileName: string | null) => ipcRenderer.invoke(IPC.setSyllabus, course, fileName),
  suggestTasks: (course: string) => ipcRenderer.invoke(IPC.suggestTasks, course),
  createCourse: (name: string) => ipcRenderer.invoke(IPC.createCourse, name),
  pickPdfs: (course: string) => ipcRenderer.invoke(IPC.pickPdfs, course),
  importPdfs: (course: string, paths: string[]) => ipcRenderer.invoke(IPC.importPdfs, course, paths),
  openFile: (course: string, fileName: string) => ipcRenderer.invoke(IPC.openFile, course, fileName),
  trashFile: (course: string, fileName: string) => ipcRenderer.invoke(IPC.trashFile, course, fileName),
  // Dropped files only expose their path through webUtils in a sandboxed window.
  pathForFile: (file: File) => webUtils.getPathForFile(file),
  grades: {
    load: (course: string) => ipcRenderer.invoke(IPC.gradesLoad, course),
    all: () => ipcRenderer.invoke(IPC.gradesAll),
    add: (course: string, input: unknown) => ipcRenderer.invoke(IPC.gradesAdd, course, input),
    update: (course: string, id: string, patch: unknown) => ipcRenderer.invoke(IPC.gradesUpdate, course, id, patch),
    remove: (course: string, id: string) => ipcRenderer.invoke(IPC.gradesDelete, course, id),
    setTarget: (course: string, target: number | null) => ipcRenderer.invoke(IPC.gradesTarget, course, target),
  },
  chat: {
    load: (course: string, fileName: string) => ipcRenderer.invoke(IPC.chatLoad, course, fileName),
    clear: (course: string, fileName: string) => ipcRenderer.invoke(IPC.chatClear, course, fileName),
  },
  announcements: {
    list: (course: string) => ipcRenderer.invoke(IPC.annList, course),
    recent: () => ipcRenderer.invoke(IPC.annRecent),
    add: (course: string, input: unknown) => ipcRenderer.invoke(IPC.annAdd, course, input),
    setPinned: (course: string, id: string, pinned: boolean) => ipcRenderer.invoke(IPC.annPin, course, id, pinned),
    remove: (course: string, id: string) => ipcRenderer.invoke(IPC.annDelete, course, id),
  },
  homework: {
    list: (course: string) => ipcRenderer.invoke(IPC.homeworkList, course),
    all: () => ipcRenderer.invoke(IPC.homeworkAll),
    add: (course: string, input: unknown) => ipcRenderer.invoke(IPC.homeworkAdd, course, input),
    update: (course: string, id: string, patch: unknown) => ipcRenderer.invoke(IPC.homeworkUpdate, course, id, patch),
    remove: (course: string, id: string) => ipcRenderer.invoke(IPC.homeworkDelete, course, id),
  },
});
