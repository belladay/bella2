import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { watchCourses } from "../main/watcher";
import { CACHE_DIR_NAME } from "../engine/cache";

const SAMPLE = path.join(__dirname, "..", "..", "samples", "ECE-1000", "lecture-03-flip-flops.pdf");

function waitFor(check: () => Promise<boolean>, ms = 8000): Promise<void> {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = async () => {
      if (await check().catch(() => false)) return resolve();
      if (Date.now() - start > ms) return reject(new Error("timed out"));
      setTimeout(tick, 100);
    };
    tick();
  });
}

test("picks up a dropped PDF, caches it, and notices a new course", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "bella-root-"));
  await fs.mkdir(path.join(root, "Physics"));
  const events: (string | null)[] = [];
  const watcher = watchCourses(root, (c) => events.push(c));
  await new Promise<void>((r) => watcher.once("ready", () => r()));

  try {
    await fs.copyFile(SAMPLE, path.join(root, "Physics", "week1.pdf"));
    await waitFor(async () => events.includes("Physics"));
    // The text gets extracted in the background without anyone asking.
    await waitFor(async () => {
      await fs.access(path.join(root, "Physics", CACHE_DIR_NAME, "week1.pdf.json"));
      return true;
    });

    await fs.mkdir(path.join(root, "Chemistry"));
    await waitFor(async () => events.includes(null));

    events.length = 0;
    await fs.rm(path.join(root, "Physics", "week1.pdf"));
    await waitFor(async () => events.includes("Physics"));
    await waitFor(async () => {
      try {
        await fs.access(path.join(root, "Physics", CACHE_DIR_NAME, "week1.pdf.json"));
        return false;
      } catch {
        return true;
      }
    });
  } finally {
    await watcher.close();
  }
});
