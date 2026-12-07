import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import {
  applyOrganizePlan,
  buildOrganizeMessage,
  listFolders,
  listInbox,
  parseOrganizePlan,
  planOrganize,
  safeFolder,
  safeName,
  undoLastOrganize,
} from "../engine/organize";
import { MessagesClient } from "../engine/claude";

async function course(files: string[]): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bella-organize-"));
  for (const f of files) {
    await fs.mkdir(path.dirname(path.join(dir, f)), { recursive: true });
    await fs.writeFile(path.join(dir, f), f);
  }
  return dir;
}

test("lists what's in the Inbox and the course's folders", async () => {
  const dir = await course(["Inbox/scan1.pdf", "Inbox/.DS_Store", "Inbox/Nested/x.pdf", "Lectures/week1.pdf", "Labs/Lab 1/sheet.pdf"]);
  assert.deepEqual(await listInbox(dir), ["Inbox/scan1.pdf"]);
  assert.deepEqual(await listFolders(dir), ["Labs", "Labs/Lab 1", "Lectures"]);
  assert.deepEqual(await listInbox(await course([])), []);
});

test("keeps destinations inside the course and extensions unchanged", () => {
  assert.equal(safeFolder("Lectures"), "Lectures");
  assert.equal(safeFolder("Assignments/Assignment 2/extra"), "Assignments/Assignment 2");
  for (const bad of ["../../Desktop", "Inbox", "inbox/sub", ".bella", "", "   "]) assert.equal(safeFolder(bad), "Other", bad);
  assert.equal(safeName("Week 03 - Cell Membranes", "Inbox/scan.pdf"), "Week 03 - Cell Membranes.pdf");
  assert.equal(safeName("Notes.docx", "Inbox/a.pdf"), "Notes.docx.pdf"); // extension can't change
  assert.equal(safeName("../../evil/../x.pdf", "Inbox/a.pdf"), "x.pdf");
  assert.equal(safeName("  ", "Inbox/a.pdf"), "a.pdf");
  assert.equal(safeName('bad:"name"?', "Inbox/a.pdf"), "badname.pdf");
});

test("asks Claude with names and excerpts, and only accepts files it asked about", async () => {
  let sent = "";
  const client: MessagesClient = {
    messages: {
      create: async (p) => {
        sent = p.messages[0].content as string;
        return {
          content: [{ type: "text", text: '[{"file":"Inbox/scan1.pdf","folder":"Lectures","name":"Week 01 - Cells.pdf"},{"file":"Inbox/other.pdf","folder":"X","name":"y"},{"file":"Inbox/scan1.pdf","folder":"Dup","name":"dup"}]' }],
        };
      },
    },
  };
  const plan = await planOrganize({ courseName: "HKR 2311", files: [{ name: "Inbox/scan1.pdf", excerpt: "Lecture 1: Cells" }], folders: ["Lectures"], client });
  assert.deepEqual(plan, [{ file: "Inbox/scan1.pdf", folder: "Lectures", name: "Week 01 - Cells.pdf" }]);
  assert.match(sent, /Existing folders: Lectures/);
  assert.match(sent, /<file name="Inbox\/scan1.pdf">\nLecture 1: Cells/);
  assert.match(buildOrganizeMessage("X", [{ name: "Inbox/a.key", excerpt: "" }], []), /no readable text/);
  assert.throws(() => parseOrganizePlan("nope", []), /didn't return a plan/);
});

test("moves files without overwriting, logs them, and undo puts them back", async () => {
  const dir = await course(["Inbox/scan1.pdf", "Inbox/scan2.pdf", "Lectures/Week 01 - Cells.pdf"]);
  const moves = await applyOrganizePlan(dir, [
    { file: "Inbox/scan1.pdf", folder: "Lectures", name: "Week 01 - Cells.pdf" }, // name taken: gets (2)
    { file: "Inbox/scan2.pdf", folder: "../../outside", name: "x" }, // unsafe folder: goes to Other
    { file: "Inbox/missing.pdf", folder: "Lectures", name: "z" }, // not in the Inbox: skipped
  ]);
  assert.deepEqual(moves, [
    { from: "Inbox/scan1.pdf", to: "Lectures/Week 01 - Cells (2).pdf" },
    { from: "Inbox/scan2.pdf", to: "Other/x.pdf" },
  ]);
  assert.equal(await fs.readFile(path.join(dir, "Lectures", "Week 01 - Cells.pdf"), "utf8"), "Lectures/Week 01 - Cells.pdf"); // untouched
  assert.equal(await fs.readFile(path.join(dir, "Lectures", "Week 01 - Cells (2).pdf"), "utf8"), "Inbox/scan1.pdf");
  assert.deepEqual(await listInbox(dir), []);

  const undone = await undoLastOrganize(dir);
  assert.equal(undone.length, 2);
  assert.deepEqual(await listInbox(dir), ["Inbox/scan1.pdf", "Inbox/scan2.pdf"]);
  assert.deepEqual(await undoLastOrganize(dir), []); // nothing left to undo
});
