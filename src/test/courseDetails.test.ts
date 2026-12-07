import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import {
  addContact,
  applySyllabusDetails,
  deleteContact,
  getCourseDetails,
  parseSyllabusDetails,
  readSyllabusDetails,
  updateContact,
  updateCourseDetails,
} from "../engine/courseDetails";
import { MessagesClient } from "../engine/claude";

const tempCourse = () => fs.mkdtemp(path.join(os.tmpdir(), "bella-details-"));

test("saves a colour and description, and rejects a bad colour", async () => {
  const dir = await tempCourse();
  assert.deepEqual(await getCourseDetails(dir), { contacts: [] });
  await updateCourseDetails(dir, { color: "#5A9479", description: "  Cells, tissues and organs.  " });
  assert.deepEqual(await getCourseDetails(dir), { color: "#5a9479", description: "Cells, tissues and organs.", contacts: [] });
  await assert.rejects(updateCourseDetails(dir, { color: "green" }), /Colour/);
  await updateCourseDetails(dir, { color: null });
  assert.equal((await getCourseDetails(dir)).color, undefined);
});

test("adds, edits and removes contacts", async () => {
  const dir = await tempCourse();
  const c = await addContact(dir, { name: " Dr. Smith ", role: "Instructor", email: "", officeHours: "Tue 2-4pm" });
  assert.deepEqual({ ...c, id: "x" }, { id: "x", name: "Dr. Smith", role: "Instructor", officeHours: "Tue 2-4pm" });
  await updateContact(dir, c.id, { office: "EN-3029", role: "" });
  const [saved] = (await getCourseDetails(dir)).contacts;
  assert.equal(saved.office, "EN-3029");
  assert.equal(saved.role, undefined);
  await assert.rejects(updateContact(dir, c.id, { name: "  " }), /needs a name/);
  await assert.rejects(addContact(dir, { name: "" }), /name/);
  await deleteContact(dir, c.id);
  assert.deepEqual((await getCourseDetails(dir)).contacts, []);
});

test("reads the syllabus and keeps what you added or edited", async () => {
  const dir = await tempCourse();
  const mine = await addContact(dir, { name: "Lab TA Jo", role: "TA" });
  await updateCourseDetails(dir, { description: "My own description." });

  let sent = "";
  const client: MessagesClient = {
    messages: {
      create: async (p) => {
        sent = p.messages[0].content as string;
        return {
          content: [{ type: "text", text: 'Here you go: {"description":"Intro to anatomy.","contacts":[{"name":"Dr. Ann Lee","role":"Instructor","email":"alee@mun.ca","officeHours":"Mon 1-3pm"},{"name":"lab ta jo","role":"TA"},{"role":"no name"}]}' }],
        };
      },
    },
  };
  const found = await readSyllabusDetails({ syllabusName: "Admin/Outline.pdf", text: "HKR 2311 ...", client });
  assert.match(sent, /<document name="Admin\/Outline.pdf">/);
  const after = await applySyllabusDetails(dir, "Admin/Outline.pdf", found);
  assert.equal(after.description, "My own description."); // not overwritten
  assert.deepEqual(after.contacts.map((c) => [c.name, !!c.fromSyllabus]), [["Dr. Ann Lee", true], ["Lab TA Jo", false]]);
  assert.equal(after.filledFrom, "Admin/Outline.pdf");
  assert.ok(after.contacts.find((c) => c.id === mine.id));

  // A refresh replaces the syllabus contacts but not yours.
  const again = await applySyllabusDetails(dir, "Admin/Outline.pdf", { contacts: [{ name: "Dr. Ann Lee", office: "SN-2001" }] });
  assert.deepEqual(again.contacts.map((c) => [c.name, c.office ?? null]), [["Dr. Ann Lee", "SN-2001"], ["Lab TA Jo", null]]);
});

test("fills the description from the syllabus when you haven't written one", async () => {
  const dir = await tempCourse();
  const after = await applySyllabusDetails(dir, "s.pdf", { description: "Intro to anatomy.", contacts: [] });
  assert.equal(after.description, "Intro to anatomy.");
  assert.equal(after.descriptionFromSyllabus, true);
  assert.throws(() => parseSyllabusDetails("no json here"), /Couldn't read/);
});
