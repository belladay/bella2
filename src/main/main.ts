import { app, BrowserWindow, dialog, ipcMain, powerMonitor, shell } from "electron";
import dotenv from "dotenv";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { createCourse, importPdfs, listCourses, listPdfs, resolvePdf } from "../engine/course";
import { getDocumentText } from "../engine/cache";
import { askAboutDocument } from "../engine/ask";
import { AskResult, CourseFile, IPC, SuggestResult } from "../shared/types";
import { getCourseInfo, setSyllabus } from "../engine/courseInfo";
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
} from "../engine/grades";
import { suggestTasks, SourceDoc } from "../engine/suggest";
import { watchCourses } from "./watcher";
import { StudyTracker } from "./tracker";
import { addStudy, loadStudy, summarizeStudy } from "../engine/study";
import { appendChat, clearChat, loadChat } from "../engine/chats";
import {
  addAnnouncement,
  deleteAnnouncement,
  listAnnouncements,
  recentAnnouncements,
  setAnnouncementPinned,
} from "../engine/announcements";
import {
  addHomework,
  deleteHomework,
  HomeworkPatch,
  listAllHomework,
  listHomework,
  NewHomework,
  updateHomework,
} from "../engine/homework";

// The .env file sits in the project folder, next to package.json.
dotenv.config({ path: path.join(app.getAppPath(), ".env") });

export const coursesRoot = path.resolve(
  process.env.BELLA_COURSES_DIR || path.join(os.homedir(), "Bella2", "Courses")
);

function courseDir(course: string): string {
  const dir = path.resolve(coursesRoot, course);
  if (path.dirname(dir) !== coursesRoot) throw new Error(`Unknown course "${course}"`);
  return dir;
}

let mainWindow: BrowserWindow | null = null;

/** Counts as idle after 2 minutes without keyboard or mouse input. */
const IDLE_AFTER_SECONDS = 120;
const tracker = new StudyTracker({
  now: () => new Date(),
  isActive: () =>
    !!mainWindow &&
    mainWindow.isVisible() &&
    !mainWindow.isMinimized() &&
    mainWindow.isFocused() &&
    powerMonitor.getSystemIdleTime() < IDLE_AFTER_SECONDS,
  save: (course, date, add) => addStudy(courseDir(course), date, add),
});

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 780,
    minWidth: 860,
    minHeight: 520,
    title: "Bella 2",
    backgroundColor: "#e9e0cc",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.loadFile(path.join(__dirname, "..", "renderer", "index.html"));
  mainWindow.on("closed", () => (mainWindow = null));
}

function registerIpc() {
  ipcMain.handle(IPC.getCoursesRoot, () => coursesRoot);

  ipcMain.handle(IPC.listCourses, () => listCourses(coursesRoot));

  ipcMain.handle(IPC.listFiles, async (_e, course: string): Promise<CourseFile[]> => {
    const dir = courseDir(course);
    const names = await listPdfs(dir);
    return Promise.all(
      names.map(async (name) => ({ name, sizeBytes: (await fs.stat(path.join(dir, name))).size }))
    );
  });

  ipcMain.handle(
    IPC.ask,
    async (_e, course: string, fileName: string, question: string): Promise<AskResult> => {
      const dir = courseDir(course);
      let result: AskResult;
      try {
        const { text, fromCache } = await getDocumentText(dir, fileName);
        const answer = await askAboutDocument({ documentText: text, fileName, question });
        result = { ok: true, answer, fromCache };
        tracker.recordQuestion(course);
      } catch (err) {
        result = { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
      // Save answered questions so they're there next time the app opens.
      // Errors (like a missing key) are shown but not saved.
      if (result.ok) {
        await appendChat(dir, fileName, [
          { role: "user", text: question },
          { role: "bella", text: result.answer || "" },
        ]).catch((err) => console.warn("Could not save chat:", err));
      }
      return result;
    }
  );

  ipcMain.handle(IPC.chatLoad, (_e, course: string, fileName: string) => loadChat(courseDir(course), fileName));
  ipcMain.handle(IPC.chatClear, (_e, course: string, fileName: string) => clearChat(courseDir(course), fileName));

  ipcMain.handle(IPC.homeworkList, (_e, course: string) => listHomework(courseDir(course)));
  ipcMain.handle(IPC.homeworkAll, () => listAllHomework(coursesRoot));
  ipcMain.handle(IPC.homeworkAdd, (_e, course: string, input: NewHomework) =>
    addHomework(courseDir(course), input)
  );
  ipcMain.handle(IPC.homeworkUpdate, (_e, course: string, id: string, patch: HomeworkPatch) =>
    updateHomework(courseDir(course), id, patch)
  );
  ipcMain.handle(IPC.homeworkDelete, (_e, course: string, id: string) => deleteHomework(courseDir(course), id));

  ipcMain.handle(IPC.annList, (_e, course: string) => listAnnouncements(courseDir(course)));
  ipcMain.handle(IPC.annRecent, () => recentAnnouncements(coursesRoot));
  ipcMain.handle(IPC.annAdd, (_e, course: string, input: { title: string; body?: string }) =>
    addAnnouncement(courseDir(course), input)
  );
  ipcMain.handle(IPC.annPin, (_e, course: string, id: string, pinned: boolean) =>
    setAnnouncementPinned(courseDir(course), id, pinned)
  );
  ipcMain.handle(IPC.annDelete, (_e, course: string, id: string) => deleteAnnouncement(courseDir(course), id));

  ipcMain.handle(IPC.courseInfo, (_e, course: string) => getCourseInfo(courseDir(course)));
  ipcMain.handle(IPC.setSyllabus, (_e, course: string, fileName: string | null) =>
    setSyllabus(courseDir(course), fileName)
  );

  ipcMain.handle(IPC.suggestTasks, async (_e, course: string): Promise<SuggestResult> => {
    try {
      const dir = courseDir(course);
      const [info, pdfs, homework] = await Promise.all([getCourseInfo(dir), listPdfs(dir), listHomework(dir)]);
      if (pdfs.length === 0) throw new Error("Add some PDFs to this course first.");
      const docs: SourceDoc[] = [];
      for (const fileName of pdfs) {
        const { text } = await getDocumentText(dir, fileName);
        docs.push({ fileName, text, isSyllabus: fileName === info.syllabus });
      }
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      const result = await suggestTasks({
        courseName: course,
        docs,
        existingTitles: homework.map((h) => h.title),
        today,
      });
      return { ok: true, ...result };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle(IPC.createCourse, (_e, name: string) => createCourse(coursesRoot, name));

  ipcMain.handle(IPC.pickPdfs, async (_e, course: string) => {
    const dir = courseDir(course);
    const opts: Electron.OpenDialogOptions = {
      title: `Add PDFs to ${course}`,
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "PDF", extensions: ["pdf"] }],
    };
    const picked = mainWindow ? await dialog.showOpenDialog(mainWindow, opts) : await dialog.showOpenDialog(opts);
    if (picked.canceled) return [];
    return importPdfs(dir, picked.filePaths);
  });

  ipcMain.handle(IPC.importPdfs, (_e, course: string, paths: string[]) => importPdfs(courseDir(course), paths));

  ipcMain.handle(IPC.openFile, async (_e, course: string, fileName: string) => {
    const err = await shell.openPath(resolvePdf(courseDir(course), fileName));
    if (err) throw new Error(err);
  });

  // Moves the PDF to the system Trash so it can be recovered.
  ipcMain.handle(IPC.trashFile, async (_e, course: string, fileName: string) => {
    await shell.trashItem(resolvePdf(courseDir(course), fileName));
  });

  ipcMain.handle(IPC.gradesLoad, async (_e, course: string) => {
    const grades = await loadGrades(courseDir(course));
    return { grades, summary: summarize(grades) };
  });
  ipcMain.handle(IPC.gradesAll, () => allGradeSummaries(coursesRoot));
  ipcMain.handle(IPC.gradesAdd, (_e, course: string, input: NewAssessment) => addAssessment(courseDir(course), input));
  ipcMain.handle(IPC.gradesUpdate, (_e, course: string, id: string, patch: AssessmentPatch) =>
    updateAssessment(courseDir(course), id, patch)
  );
  ipcMain.handle(IPC.gradesDelete, (_e, course: string, id: string) => deleteAssessment(courseDir(course), id));
  ipcMain.handle(IPC.gradesTarget, (_e, course: string, target: number | null) => setTarget(courseDir(course), target));

  ipcMain.handle(IPC.setActiveCourse, (_e, course: string | null) => {
    if (course) courseDir(course); // throws for an unknown course
    tracker.setCourse(course);
  });

  ipcMain.handle(IPC.overview, async () => {
    await tracker.flush(); // include time from the last minute
    const courses = await listCourses(coursesRoot);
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

  ipcMain.handle(IPC.openCoursesFolder, async () => {
    await fs.mkdir(coursesRoot, { recursive: true });
    await shell.openPath(coursesRoot);
  });
}

app.whenReady().then(async () => {
  await fs.mkdir(coursesRoot, { recursive: true });
  registerIpc();
  createWindow();
  tracker.start();
  watchCourses(coursesRoot, (course) => {
    mainWindow?.webContents.send(IPC.libraryChanged, course);
  });
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// Save any buffered study time before the app exits.
let quitting = false;
app.on("before-quit", (e) => {
  if (quitting) return;
  quitting = true;
  e.preventDefault();
  tracker.stop().finally(() => app.quit());
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

export function getMainWindow() {
  return mainWindow;
}
