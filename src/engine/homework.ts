import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { CACHE_DIR_NAME } from "./cache";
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
  done: boolean;
  createdAt: string;
}

export type NewHomework = Pick<HomeworkItem, "title" | "dueDate"> & Partial<Pick<HomeworkItem, "dueTime" | "notes">>;
export type HomeworkPatch = Partial<Pick<HomeworkItem, "title" | "dueDate" | "dueTime" | "notes" | "done">>;

export interface CourseHomework extends HomeworkItem {
  course: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function homeworkPath(courseDir: string): string {
  return path.join(courseDir, CACHE_DIR_NAME, "homework.json");
}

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
  try {
    const items = JSON.parse(await fs.readFile(homeworkPath(courseDir), "utf8")) as HomeworkItem[];
    return items.sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
  } catch {
    return [];
  }
}

async function save(courseDir: string, items: HomeworkItem[]) {
  const file = homeworkPath(courseDir);
  await fs.mkdir(path.dirname(file), { recursive: true });
  // Write to a temp file first so a crash mid-write can't corrupt the list.
  const tmp = `${file}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(items, null, 2));
  await fs.rename(tmp, file);
}

export async function addHomework(courseDir: string, input: NewHomework): Promise<HomeworkItem> {
  validate(input);
  const item: HomeworkItem = {
    id: crypto.randomUUID(),
    title: input.title.trim(),
    dueDate: input.dueDate,
    ...(input.dueTime ? { dueTime: input.dueTime } : {}),
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
    done: false,
    createdAt: new Date().toISOString(),
  };
  const items = await listHomework(courseDir);
  items.push(item);
  await save(courseDir, items);
  return item;
}

export async function updateHomework(courseDir: string, id: string, patch: HomeworkPatch): Promise<HomeworkItem> {
  validate(patch);
  const items = await listHomework(courseDir);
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
  if (patch.done !== undefined) item.done = patch.done;
  await save(courseDir, items);
  return item;
}

export async function deleteHomework(courseDir: string, id: string): Promise<void> {
  const items = await listHomework(courseDir);
  await save(courseDir, items.filter((h) => h.id !== id));
}

/** All homework across every course, sorted by due date. */
export async function listAllHomework(coursesRoot: string): Promise<CourseHomework[]> {
  const courses = await listCourses(coursesRoot);
  const all: CourseHomework[] = [];
  for (const course of courses) {
    for (const h of await listHomework(path.join(coursesRoot, course))) all.push({ ...h, course });
  }
  return all.sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
}
