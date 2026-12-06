import { app } from "electron";
import dotenv from "dotenv";
import os from "os";
import path from "path";

// The .env file sits in the project folder, next to package.json. It's loaded
// here, before anything else reads process.env. An installed app has no .env;
// the key and folder come from Settings instead (see settings.ts).
dotenv.config({ path: path.join(app.getAppPath(), ".env") });

/** Where courses live until the user picks a folder: BELLA_COURSES_DIR, or ~/Bella2/Courses. */
export const defaultCoursesRoot = path.resolve(
  process.env.BELLA_COURSES_DIR || path.join(os.homedir(), "Bella2", "Courses")
);

let root = defaultCoursesRoot;

/** The folder that holds one subfolder per course. Can change when the user picks a new one. */
export function getCoursesRoot(): string {
  return root;
}

export function setCoursesRoot(dir: string) {
  root = path.resolve(dir);
}

/** Folder for a course by name. Throws for a name that points outside the courses root. */
export function courseDir(course: string): string {
  const dir = path.resolve(root, course);
  if (path.dirname(dir) !== root) throw new Error(`Unknown course "${course}"`);
  return dir;
}
