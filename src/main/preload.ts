import { contextBridge, ipcRenderer } from "electron";

// Kept in sync with IPC in src/shared/types.ts. A sandboxed preload can only
// require "electron", so the channel names are repeated here.
const IPC = {
  getCoursesRoot: "bella:get-courses-root",
  listCourses: "bella:list-courses",
  listFiles: "bella:list-files",
  ask: "bella:ask",
  openCoursesFolder: "bella:open-courses-folder",
  libraryChanged: "bella:library-changed",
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
});
