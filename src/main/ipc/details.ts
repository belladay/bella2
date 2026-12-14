import { ipcMain } from "electron";
import path from "path";
import { IPC } from "../../shared/types";
import { courseDir, getCoursesRoot } from "../config";
import { failure, fillFromSyllabusOnce, IpcContext } from "./context";
import { listCourses } from "../../engine/course";
import { getCourseInfo } from "../../engine/courseInfo";
import {
  addContact,
  ContactPatch,
  deleteContact,
  DetailsPatch,
  fillDetailsFromSyllabus,
  getCourseDetails,
  NewContact,
  updateContact,
  updateCourseDetails,
} from "../../engine/courseDetails";

/** Course overview: colour, description and contacts, filled from the syllabus. */
export function registerDetailsIpc(ctx: IpcContext) {
  ipcMain.handle(IPC.courseDetails, async (_e, course: string) => {
    const dir = courseDir(course);
    const [details, info] = await Promise.all([getCourseDetails(dir), getCourseInfo(dir)]);
    // First time a syllabus is known (or it changed), fill the details from it in the background.
    fillFromSyllabusOnce(ctx, "details", course, info.syllabus, details.filledFrom, () => fillDetailsFromSyllabus(dir));
    return { ...details, syllabus: info.syllabus ?? null };
  });

  ipcMain.handle(IPC.fillDetails, async (_e, course: string) => {
    try {
      return { ok: true, details: await fillDetailsFromSyllabus(courseDir(course)) };
    } catch (err) {
      return failure(err);
    }
  });

  ipcMain.handle(IPC.updateDetails, (_e, course: string, patch: DetailsPatch) => updateCourseDetails(courseDir(course), patch));
  ipcMain.handle(IPC.contactAdd, (_e, course: string, input: NewContact) => addContact(courseDir(course), input));
  ipcMain.handle(IPC.contactUpdate, (_e, course: string, id: string, patch: ContactPatch) =>
    updateContact(courseDir(course), id, patch)
  );
  ipcMain.handle(IPC.contactDelete, (_e, course: string, id: string) => deleteContact(courseDir(course), id));

  // Colours picked for each course, for the sidebar, calendar and tags.
  ipcMain.handle(IPC.courseColors, async () => {
    const root = getCoursesRoot();
    const out: Record<string, string> = {};
    for (const course of await listCourses(root)) {
      const { color } = await getCourseDetails(path.join(root, course));
      if (color) out[course] = color;
    }
    return out;
  });

  // Everyone in every course, for the Contacts page.
  ipcMain.handle(IPC.allContacts, async () => {
    const root = getCoursesRoot();
    const out = [];
    for (const course of await listCourses(root)) {
      const { contacts } = await getCourseDetails(path.join(root, course));
      out.push({ course, contacts });
    }
    return out;
  });
}
