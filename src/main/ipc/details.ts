import { ipcMain } from "electron";
import path from "path";
import { IPC } from "../../shared/types";
import { courseDir, getCoursesRoot } from "../config";
import { failure, IpcContext } from "./context";
import { listCourses } from "../../engine/course";
import { getCourseInfo } from "../../engine/courseInfo";
import { getDocumentText } from "../../engine/cache";
import {
  addContact,
  applySyllabusDetails,
  ContactPatch,
  deleteContact,
  DetailsPatch,
  getCourseDetails,
  NewContact,
  readSyllabusDetails,
  updateContact,
  updateCourseDetails,
} from "../../engine/courseDetails";

/** Reads the course's syllabus and saves the description and contacts found in it. */
async function fillFromSyllabus(dir: string) {
  const { syllabus } = await getCourseInfo(dir);
  if (!syllabus) throw new Error("Mark a syllabus in Files first (or add one named like \"syllabus\" or \"course outline\").");
  const { text } = await getDocumentText(dir, syllabus);
  const found = await readSyllabusDetails({ syllabusName: syllabus, text });
  return applySyllabusDetails(dir, syllabus, found);
}

// Remembers which course + syllabus has been tried automatically, so a failure isn't retried on every open.
const autoTried = new Set<string>();

/** Course overview: colour, description and contacts, filled from the syllabus. */
export function registerDetailsIpc(ctx: IpcContext) {
  ipcMain.handle(IPC.courseDetails, async (_e, course: string) => {
    const dir = courseDir(course);
    const [details, info] = await Promise.all([getCourseDetails(dir), getCourseInfo(dir)]);
    // First time a syllabus is known (or it changed), fill the details from it in the background.
    const key = `${dir}\n${info.syllabus}`;
    if (info.syllabus && details.filledFrom !== info.syllabus && process.env.ANTHROPIC_API_KEY && !autoTried.has(key)) {
      autoTried.add(key);
      fillFromSyllabus(dir)
        .then(() => ctx.getWindow()?.webContents.send(IPC.libraryChanged, course))
        .catch((err) => console.warn(`Couldn't fill details for ${course}:`, err instanceof Error ? err.message : err));
    }
    return { ...details, syllabus: info.syllabus ?? null };
  });

  ipcMain.handle(IPC.fillDetails, async (_e, course: string) => {
    try {
      return { ok: true, details: await fillFromSyllabus(courseDir(course)) };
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
