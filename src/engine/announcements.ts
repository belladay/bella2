import path from "path";
import crypto from "crypto";
import { courseData } from "./store";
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

const KEY = "announcements";

/** Changes the announcement list as one step (see CourseData.update). */
function change(courseDir: string, fn: (items: Announcement[]) => Announcement[] | void) {
  return courseData(courseDir).update<Announcement[]>(KEY, [], fn);
}

/** Pinned first, then newest first. */
function order(a: Announcement, b: Announcement): number {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
  return b.createdAt.localeCompare(a.createdAt);
}

export async function listAnnouncements(courseDir: string): Promise<Announcement[]> {
  const items = await courseData(courseDir).read<Announcement[]>(KEY, []);
  return items.sort(order);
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
  await change(courseDir, (items) => [...items, item]);
  return item;
}

export async function setAnnouncementPinned(courseDir: string, id: string, pinned: boolean): Promise<void> {
  await change(courseDir, (items) => {
    const item = items.find((a) => a.id === id);
    if (!item) throw new Error("That announcement no longer exists");
    item.pinned = pinned;
  });
}

export async function deleteAnnouncement(courseDir: string, id: string): Promise<void> {
  await change(courseDir, (items) => items.filter((a) => a.id !== id));
}

/** Most recent announcements across all courses (pinned first). */
export async function recentAnnouncements(coursesRoot: string, limit = 5): Promise<CourseAnnouncement[]> {
  const all: CourseAnnouncement[] = [];
  for (const course of await listCourses(coursesRoot)) {
    for (const a of await listAnnouncements(path.join(coursesRoot, course))) all.push({ ...a, course });
  }
  return all.sort(order).slice(0, limit);
}
