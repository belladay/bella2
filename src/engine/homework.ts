import path from "path";
import crypto from "crypto";
import { courseData } from "./store";
import { listCourses } from "./course";

/**
 * Homework lives in each course folder at .bella/homework.json, so it moves
 * with the course folder. No database, just a small JSON file.
 */
export interface HomeworkItem {
  id: string;
  title: string;
  /** Due date as YYYY-MM-DD. */
  dueDate: string;
  /** Optional time as HH:MM (24h). */
  dueTime?: string;
  notes?: string;
  /** Longer details for the assignment page: instructions, requirements, pasted assignment text. */
  description?: string;
  done: boolean;
  createdAt: string;
}

export type NewHomework = Pick<HomeworkItem, "title" | "dueDate"> & Partial<Pick<HomeworkItem, "dueTime" | "notes" | "description">>;
export type HomeworkPatch = Partial<Pick<HomeworkItem, "title" | "dueDate" | "dueTime" | "notes" | "description" | "done">>;

const MAX_DESCRIPTION = 20_000;

export interface CourseHomework extends HomeworkItem {
  course: string;
}

const KEY = "homework";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function validate(item: Partial<HomeworkItem>) {
  if (item.title !== undefined && !item.title.trim()) throw new Error("Homework needs a title");
  if (item.dueDate !== undefined && !DATE_RE.test(item.dueDate)) throw new Error("Due date must be YYYY-MM-DD");
  if (item.dueTime && !TIME_RE.test(item.dueTime)) throw new Error("Due time must be HH:MM");
}

/** Sort key: due date, then time (no time sorts as end of day), then title. */
function sortKey(h: HomeworkItem): string {
  return `${h.dueDate} ${h.dueTime ?? "99:99"} ${h.title.toLowerCase()}`;
}

export async function listHomework(courseDir: string): Promise<HomeworkItem[]> {
  const items = await courseData(courseDir).read<HomeworkItem[]>(KEY, []);
  return items.sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
}

/** Changes the homework list as one step (see CourseData.update). */
function change(courseDir: string, fn: (items: HomeworkItem[]) => HomeworkItem[] | void) {
  return courseData(courseDir).update<HomeworkItem[]>(KEY, [], fn);
}

export async function addHomework(courseDir: string, input: NewHomework): Promise<HomeworkItem> {
  validate(input);
  const item: HomeworkItem = {
    id: crypto.randomUUID(),
    title: input.title.trim(),
    dueDate: input.dueDate,
    ...(input.dueTime ? { dueTime: input.dueTime } : {}),
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
    ...(input.description?.trim() ? { description: input.description.trim().slice(0, MAX_DESCRIPTION) } : {}),
    done: false,
    createdAt: new Date().toISOString(),
  };
  await change(courseDir, (items) => [...items, item]);
  return item;
}

export async function updateHomework(courseDir: string, id: string, patch: HomeworkPatch): Promise<HomeworkItem> {
  validate(patch);
  let updated: HomeworkItem | undefined;
  await change(courseDir, (items) => {
    const item = items.find((h) => h.id === id);
    if (!item) throw new Error("That homework item no longer exists");
    if (patch.title !== undefined) item.title = patch.title.trim();
    if (patch.dueDate !== undefined) item.dueDate = patch.dueDate;
    if (patch.dueTime !== undefined) {
      if (patch.dueTime) item.dueTime = patch.dueTime;
      else delete item.dueTime;
    }
    if (patch.notes !== undefined) {
      if (patch.notes.trim()) item.notes = patch.notes.trim();
      else delete item.notes;
    }
    if (patch.description !== undefined) {
      if (patch.description.trim()) item.description = patch.description.trim().slice(0, MAX_DESCRIPTION);
      else delete item.description;
    }
    if (patch.done !== undefined) item.done = patch.done;
    updated = item;
  });
  return updated!;
}

export async function deleteHomework(courseDir: string, id: string): Promise<void> {
  await change(courseDir, (items) => items.filter((h) => h.id !== id));
}

/**
 * Calendar items that don't belong to a course (a meeting, an appointment) use
 * this as their course name. They're saved in the courses folder's own .bella
 * folder, next to the course folders.
 */
export const NO_COURSE = "";

/** All homework across every course, plus items with no course, sorted by due date. */
export async function listAllHomework(coursesRoot: string): Promise<CourseHomework[]> {
  const courses = await listCourses(coursesRoot);
  const all: CourseHomework[] = (await listHomework(coursesRoot)).map((h) => ({ ...h, course: NO_COURSE }));
  for (const course of courses) {
    for (const h of await listHomework(path.join(coursesRoot, course))) all.push({ ...h, course });
  }
  return all.sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
}
