import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { createCourse, importFiles, listCourseFiles, listCourses, listDocuments, listMaterials, renameCourse, resolveMaterial, safeRelPath } from "../engine/course";
import { getCourseInfo, guessSyllabus, setSyllabus } from "../engine/courseInfo";

const SAMPLE = path.join(__dirname, "..", "..", "samples", "ECE-1000", "lecture-03-flip-flops.pdf");

test("creates courses and rejects bad or duplicate names", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "bella-courses-"));
  assert.equal(await createCourse(root, "  ECE   8400  "), "ECE 8400");
  await fs.access(path.join(root, "ECE 8400", "Inbox")); // every new course gets an Inbox
  assert.deepEqual(await listCourses(root), ["ECE 8400"]);
  await assert.rejects(createCourse(root, "ECE 8400"), /already exists/);
  await assert.rejects(createCourse(root, "a/b"), /can't/);
  await assert.rejects(createCourse(root, ".hidden"), /can't/);
  await assert.rejects(createCourse(root, "   "), /name/);
});

test("imports readable files without overwriting and skips ones Bella can't read", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "bella-import-"));
  const course = path.join(root, "Physics");
  await fs.mkdir(course);
  const video = path.join(root, "lecture.mov");
  await fs.writeFile(video, "not readable");
  const first = await importFiles(course, [SAMPLE, video]);
  const second = await importFiles(course, [SAMPLE]);
  assert.deepEqual(first, ["Inbox/lecture-03-flip-flops.pdf"]);
  assert.deepEqual(second, ["Inbox/lecture-03-flip-flops (2).pdf"]);
  assert.deepEqual(await listDocuments(course), ["Inbox/lecture-03-flip-flops (2).pdf", "Inbox/lecture-03-flip-flops.pdf"]);
});

test("renames a course and keeps what's inside it", async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "bella-rename-"));
  await createCourse(root, "ECE 8400");
  await createCourse(root, "ECE 7620");
  await fs.mkdir(path.join(root, "ECE 8400", ".bella"));
  await fs.writeFile(path.join(root, "ECE 8400", ".bella", "homework.json"), "[]");
  assert.equal(await renameCourse(root, "ECE 8400", "  RTOS  "), "RTOS");
  assert.deepEqual(await listCourses(root), ["ECE 7620", "RTOS"]);
  await fs.access(path.join(root, "RTOS", ".bella", "homework.json"));
  await assert.rejects(renameCourse(root, "RTOS", "ECE 7620"), /already exists/);
  await assert.rejects(renameCourse(root, "RTOS", "a/b"), /can't/);
  await assert.rejects(renameCourse(root, "Gone", "New"), /doesn't exist/);
  await assert.rejects(renameCourse(root, "../outside", "New"), /doesn't exist/);
});

test("finds files in subfolders, course folder's own files first", async () => {
  const course = await fs.mkdtemp(path.join(os.tmpdir(), "bella-subfolders-"));
  const write = async (rel: string) => {
    await fs.mkdir(path.dirname(path.join(course, rel)), { recursive: true });
    await fs.writeFile(path.join(course, rel), "x");
  };
  for (const f of ["syllabus.pdf", "Lectures/week2.pdf", "Lectures/week1.pdf", "Assessments/midterm.pdf",
    "Assessments/Old/2024.pdf", "Lectures/notes.txt", "Lectures/recording.mov", ".bella/cache.pdf", ".hidden/secret.pdf",
    "Labs/.DS_Store"]) {
    await write(f);
  }
  assert.deepEqual(await listMaterials(course), [
    "syllabus.pdf",
    "Assessments/midterm.pdf",
    "Assessments/Old/2024.pdf",
    "Lectures/notes.txt",
    "Lectures/week1.pdf",
    "Lectures/week2.pdf",
  ]);
  assert.equal((await listDocuments(course)).length, 6); // 5 PDFs + notes.txt
  assert.deepEqual((await listCourseFiles(course)).unreadable, ["Lectures/recording.mov"]);
  assert.equal(resolveMaterial(course, "Lectures/week1.pdf"), path.join(course, "Lectures", "week1.pdf"));
});

test("rejects file names that leave the course folder or point into hidden folders", () => {
  assert.equal(safeRelPath("Lectures//week1.pdf"), "Lectures/week1.pdf");
  assert.equal(safeRelPath("Lectures\\week1.pdf"), "Lectures/week1.pdf");
  for (const bad of ["../x.pdf", "a/../../x.pdf", ".bella/grades.json", "a/.hidden/x.pdf", "", "/"]) {
    assert.throws(() => safeRelPath(bad), /not a file/, bad);
  }
});


test("guesses the syllabus from file names, and respects your choice", async () => {
  assert.equal(guessSyllabus(["Lectures/week1.pdf", "Admin/HKR2311 Syllabus.docx", "Syllabus.pdf"]), "Syllabus.pdf");
  assert.equal(guessSyllabus(["notes.pdf", "Admin/Course Outline 2026.pdf"]), "Admin/Course Outline 2026.pdf");
  assert.equal(guessSyllabus(["notes.pdf"]), undefined);

  const course = await fs.mkdtemp(path.join(os.tmpdir(), "bella-syllabus-"));
  await fs.mkdir(path.join(course, "Admin"));
  await fs.writeFile(path.join(course, "Admin", "Course outline.pdf"), "x");
  await fs.writeFile(path.join(course, "week1.pdf"), "x");
  assert.deepEqual(await getCourseInfo(course), { syllabus: "Admin/Course outline.pdf", syllabusGuessed: true });
  assert.deepEqual(await setSyllabus(course, "week1.pdf"), { syllabus: "week1.pdf" });
  assert.deepEqual(await setSyllabus(course, null), {}); // unmarked: no more guessing
  await fs.rm(path.join(course, "week1.pdf"));
  assert.deepEqual(await getCourseInfo(course), {});
  await setSyllabus(course, "Admin/Course outline.pdf");
  assert.deepEqual(await getCourseInfo(course), { syllabus: "Admin/Course outline.pdf" });
});
