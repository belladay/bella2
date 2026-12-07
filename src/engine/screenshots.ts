import fs from "fs/promises";
import path from "path";
import { INBOX } from "./course";

/**
 * Saves a pasted screenshot into the course's Inbox as
 * "Screenshot 2026-12-05 at 22.10.31.png" and returns its path, e.g. "Inbox/Screenshot ….png".
 */
export async function saveScreenshot(courseDir: string, png: Uint8Array, when: Date = new Date()): Promise<string> {
  if (png.length === 0) throw new Error("The clipboard image was empty");
  const inbox = path.join(courseDir, INBOX);
  await fs.mkdir(inbox, { recursive: true });
  const p = (n: number) => String(n).padStart(2, "0");
  const stamp = `${when.getFullYear()}-${p(when.getMonth() + 1)}-${p(when.getDate())} at ${p(when.getHours())}.${p(when.getMinutes())}.${p(when.getSeconds())}`;
  for (let n = 1; ; n++) {
    const name = n === 1 ? `Screenshot ${stamp}.png` : `Screenshot ${stamp} (${n}).png`;
    try {
      // "wx" fails if the file exists, so two quick pastes never overwrite each other.
      await fs.writeFile(path.join(inbox, name), png, { flag: "wx" });
      return `${INBOX}/${name}`;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
    }
  }
}
