import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import {
  addAnnouncement,
  deleteAnnouncement,
  listAnnouncements,
  recentAnnouncements,
  setAnnouncementPinned,
} from "../engine/announcements";

const pause = () => new Promise((r) => setTimeout(r, 5));

test("posts, orders, pins and deletes announcements", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "bella-ann-"));
  const physics = path.join(root, "Physics");
  const chem = path.join(root, "Chemistry");
  await fs.mkdir(physics);
  await fs.mkdir(chem);

  const first = await addAnnouncement(physics, { title: "Midterm moved to Friday", body: "Room EN-2006" });
  await pause();
  await addAnnouncement(physics, { title: "No class Monday" });
  await pause();
  await addAnnouncement(chem, { title: "Lab safety quiz posted" });
  await assert.rejects(addAnnouncement(physics, { title: "  " }), /title/);

  assert.deepEqual((await listAnnouncements(physics)).map((a) => a.title), ["No class Monday", "Midterm moved to Friday"]);

  await setAnnouncementPinned(physics, first.id, true);
  assert.equal((await listAnnouncements(physics))[0].title, "Midterm moved to Friday");

  const recent = await recentAnnouncements(root);
  assert.deepEqual(recent.map((a) => `${a.course}: ${a.title}`), [
    "Physics: Midterm moved to Friday",
    "Chemistry: Lab safety quiz posted",
    "Physics: No class Monday",
  ]);

  await deleteAnnouncement(physics, first.id);
  assert.deepEqual((await listAnnouncements(physics)).map((a) => a.title), ["No class Monday"]);
});
