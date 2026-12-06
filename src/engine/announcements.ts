import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { CACHE_DIR_NAME } from "./cache";
import { listCourses } from "./course";

/** Announcements you post yourself, saved at <course>/.bella/announcements.json. */
export interface Announcement {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  createdAt: string;
}

export interface CourseAnnouncement extends Announcement {
  course: string;
}

function filePath(courseDir: string): string {
  return path.join(courseDir, CACHE_DIR_NAME, "announcements.json");
}

/** Pinned first, then newest first. */
function order(a: Announcement, b: Announcement): number {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
  return b.createdAt.localeCompare(a.createdAt);
}

export async function listAnnouncements(courseDir: string): Promise<Announcement[]> {
  try {
    const items = JSON.parse(await fs.readFile(filePath(courseDir), "utf8")) as Announcement[];
    return items.sort(order);
  } catch {
    return [];
  }
}

async function save(courseDir: string, items: Announcement[]) {
  const file = filePath(courseDir);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(items, null, 2));
  await fs.rename(tmp, file);
}

export async function addAnnouncement(courseDir: string, input: { title: string; body?: string }): Promise<Announcement> {
  const title = input.title?.trim();
  if (!title) throw new Error("Announcement needs a title");
  const item: Announcement = {
    id: crypto.randomUUID(),
    title,
    body: input.body?.trim() ?? "",
    pinned: false,
    createdAt: new Date().toISOString(),
  };
  const items = await listAnnouncements(courseDir);
  items.push(item);
  await save(courseDir, items);
  return item;
}

export async function setAnnouncementPinned(courseDir: string, id: string, pinned: boolean): Promise<void> {
  const items = await listAnnouncements(courseDir);
  const item = items.find((a) => a.id === id);
  if (!item) throw new Error("That announcement no longer exists");
  item.pinned = pinned;
  await save(courseDir, items);
}

export async function deleteAnnouncement(courseDir: string, id: string): Promise<void> {
  const items = await listAnnouncements(courseDir);
  await save(courseDir, items.filter((a) => a.id !== id));
}

/** Most recent announcements across all courses (pinned first). */
export async function recentAnnouncements(coursesRoot: string, limit = 5): Promise<CourseAnnouncement[]> {
  const all: CourseAnnouncement[] = [];
  for (const course of await listCourses(coursesRoot)) {
    for (const a of await listAnnouncements(path.join(coursesRoot, course))) all.push({ ...a, course });
  }
  return all.sort(order).slice(0, limit);
}
