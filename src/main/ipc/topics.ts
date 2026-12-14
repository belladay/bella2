import { ipcMain } from "electron";
import { IPC } from "../../shared/types";
import { courseDir } from "../config";
import { failure, fillFromSyllabusOnce, IpcContext } from "./context";
import { getCourseInfo } from "../../engine/courseInfo";
import { fillTopicsFromSyllabus, getTopics, isStudied, setTopicStudied } from "../../engine/topics";
import { awardAndNotify } from "./progress";

/** The Topics tab: week-by-week topics from the syllabus, and which ones you've studied. */
export function registerTopicsIpc(ctx: IpcContext) {
  ipcMain.handle(IPC.topicsLoad, async (_e, course: string) => {
    const dir = courseDir(course);
    const [topics, info] = await Promise.all([getTopics(dir), getCourseInfo(dir)]);
    // First time a syllabus is known (or it changed), read the topics from it in the background.
    fillFromSyllabusOnce(ctx, "topics", course, info.syllabus, topics.filledFrom, () => fillTopicsFromSyllabus(dir));
    return { ...topics, syllabus: info.syllabus ?? null };
  });

  ipcMain.handle(IPC.topicsFill, async (_e, course: string) => {
    try {
      return { ok: true, topics: await fillTopicsFromSyllabus(courseDir(course)) };
    } catch (err) {
      return failure(err);
    }
  });

  ipcMain.handle(IPC.topicsSet, async (_e, course: string, id: string, studied: boolean | null) => {
    const dir = courseDir(course);
    const before = (await getTopics(dir)).topics.find((t) => t.id === id);
    const saved = await setTopicStudied(dir, id, studied);
    const after = saved.topics.find((t) => t.id === id);
    if (before && after && isStudied(before) !== isStudied(after)) awardAndNotify(ctx, "topic", isStudied(after) ? 1 : -1);
    return saved;
  });
}
