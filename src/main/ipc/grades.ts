import { ipcMain } from "electron";
import { IPC } from "../../shared/types";
import { courseDir, getCoursesRoot } from "../config";
import { loadImageForClaude } from "../images";
import { failure } from "./context";
import { isImage, resolveMaterial } from "../../engine/course";
import { readGradesFromImage } from "../../engine/gradeImport";
import {
  addAssessment,
  allGradeSummaries,
  AssessmentPatch,
  deleteAssessment,
  loadGrades,
  NewAssessment,
  setTarget,
  summarize,
  updateAssessment,
} from "../../engine/grades";

/** Grades: assessments, target grade, and reading grades from a screenshot. */
export function registerGradeIpc() {
  ipcMain.handle(IPC.gradesLoad, async (_e, course: string) => {
    const grades = await loadGrades(courseDir(course));
    return { grades, summary: summarize(grades) };
  });
  ipcMain.handle(IPC.gradesAll, () => allGradeSummaries(getCoursesRoot()));
  ipcMain.handle(IPC.gradesAdd, (_e, course: string, input: NewAssessment) => addAssessment(courseDir(course), input));
  ipcMain.handle(IPC.gradesUpdate, (_e, course: string, id: string, patch: AssessmentPatch) =>
    updateAssessment(courseDir(course), id, patch)
  );
  ipcMain.handle(IPC.gradesDelete, (_e, course: string, id: string) => deleteAssessment(courseDir(course), id));
  ipcMain.handle(IPC.gradesTarget, (_e, course: string, target: number | null) => setTarget(courseDir(course), target));

  ipcMain.handle(IPC.readGrades, async (_e, course: string, fileName: string) => {
    try {
      const dir = courseDir(course);
      if (!isImage(fileName)) throw new Error("Pick a screenshot (an image file) to read grades from.");
      const image = loadImageForClaude(resolveMaterial(dir, fileName));
      const { assessments } = await loadGrades(dir);
      return { ok: true, rows: await readGradesFromImage({ image, existing: assessments }) };
    } catch (err) {
      return failure(err);
    }
  });
}
