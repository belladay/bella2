import { ipcMain } from "electron";
import { IPC } from "../../shared/types";
import { courseDir, getCoursesRoot } from "../config";
import { IpcContext } from "./context";
import { listCourses } from "../../engine/course";
import { loadGrades, summarize } from "../../engine/grades";
import { listHomework } from "../../engine/homework";
import { loadStudy, summarizeStudy } from "../../engine/study";

/** Study time tracking and the Overview page. */
export function registerStudyIpc(ctx: IpcContext) {
  ipcMain.handle(IPC.setActiveCourse, (_e, course: string | null) => {
    if (course) courseDir(course); // throws for an unknown course
    ctx.tracker.setCourse(course);
  });

  ipcMain.handle(IPC.overview, async () => {
    await ctx.tracker.flush(); // include time from the last minute
    const courses = await listCourses(getCoursesRoot());
    return Promise.all(
      courses.map(async (course) => {
        const dir = courseDir(course);
        const [grades, study, homework] = await Promise.all([loadGrades(dir), loadStudy(dir), listHomework(dir)]);
        const open = homework.filter((h) => !h.done);
        return {
          course,
          grade: summarize(grades),
          study: summarizeStudy(study),
          openHomework: open.length,
          nextDue: open[0] ? { title: open[0].title, dueDate: open[0].dueDate, dueTime: open[0].dueTime } : null,
        };
      })
    );
  });
}
