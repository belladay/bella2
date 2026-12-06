import { ipcMain } from "electron";
import { IPC } from "../../shared/types";
import { courseDir, getCoursesRoot } from "../config";
import {
  addAnnouncement,
  deleteAnnouncement,
  listAnnouncements,
  recentAnnouncements,
  setAnnouncementPinned,
} from "../../engine/announcements";

export function registerAnnouncementIpc() {
  ipcMain.handle(IPC.annList, (_e, course: string) => listAnnouncements(courseDir(course)));
  ipcMain.handle(IPC.annRecent, () => recentAnnouncements(getCoursesRoot()));
  ipcMain.handle(IPC.annAdd, (_e, course: string, input: { title: string; body?: string }) =>
    addAnnouncement(courseDir(course), input)
  );
  ipcMain.handle(IPC.annPin, (_e, course: string, id: string, pinned: boolean) =>
    setAnnouncementPinned(courseDir(course), id, pinned)
  );
  ipcMain.handle(IPC.annDelete, (_e, course: string, id: string) => deleteAnnouncement(courseDir(course), id));
}
