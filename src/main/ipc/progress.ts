import { ipcMain } from "electron";
import path from "path";
import { IPC } from "../../shared/types";
import { getCoursesRoot } from "../config";
import { IpcContext } from "./context";
import { listCourses } from "../../engine/course";
import { loadStudy } from "../../engine/study";
import { award, AwardKind, checkStreakBadges, loadProgress, summarizeProgress } from "../../engine/progress";

/**
 * Awards XP (progress lives in the courses folder's own .bella) and tells the
 * window, which shows "+25 XP" and any new badge. Never throws: a failed save
 * shouldn't break ticking off homework.
 */
export function awardAndNotify(ctx: IpcContext, kind: AwardKind, count = 1) {
  award(getCoursesRoot(), kind, { count })
    .then((result) => ctx.getWindow()?.webContents.send(IPC.progressChanged, result))
    .catch((err) => console.warn("Could not save progress:", err));
}

/** Streaks, XP, levels and badges. */
export function registerProgressIpc(ctx: IpcContext) {
  ipcMain.handle(IPC.progressLoad, async () => {
    await ctx.tracker.flush(); // include the last minute of study time
    const root = getCoursesRoot();
    const courses = await listCourses(root);
    const logs = await Promise.all(courses.map((c) => loadStudy(path.join(root, c))));
    let summary = summarizeProgress(await loadProgress(root), logs);
    // Streak badges can be reached by study time alone, so they're checked here.
    const newBadges = await checkStreakBadges(root, summary.streak);
    if (newBadges.length) summary = summarizeProgress(await loadProgress(root), logs);
    return { ...summary, newBadges };
  });

  // Flashcards and focus rounds happen in the window, so it reports them.
  ipcMain.handle(IPC.progressAward, (_e, kind: AwardKind) => {
    if (kind !== "card" && kind !== "round") throw new Error("Unknown award");
    awardAndNotify(ctx, kind);
  });
}
