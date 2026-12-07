// Electron main process: app lifecycle, the window, the study tracker and the
// folder watcher. IPC handlers live in ./ipc, one file per feature.
import { courseDir, getCoursesRoot } from "./config"; // loads .env first
import { app, BrowserWindow, powerMonitor } from "electron";
import fs from "fs/promises";
import path from "path";
import { IPC } from "../shared/types";
import { addStudy } from "../engine/study";
import { registerIpc } from "./ipc";
import { initSettings } from "./settings";
import { watchCourses } from "./watcher";
import { createOrganizer } from "./organizer";
import type { FSWatcher } from "chokidar";
import { StudyTracker } from "./tracker";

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
    backgroundColor: "#f4efe4",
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

/** Watches the current courses folder; restarted when the user picks a new one. */
let watcher: FSWatcher | null = null;

/** Sorts files dropped in each course's Inbox; tells the window what moved. */
const organizer = createOrganizer({
  onMoved: (course, moves) => {
    mainWindow?.webContents.send(IPC.organized, { course, count: moves.length });
    mainWindow?.webContents.send(IPC.libraryChanged, course);
  },
});
async function watchCurrentRoot() {
  await watcher?.close();
  const root = getCoursesRoot();
  await fs.mkdir(root, { recursive: true });
  watcher = watchCourses(
    root,
    (course) => mainWindow?.webContents.send(IPC.libraryChanged, course),
    (course) => organizer.schedule(course)
  );
  void organizer.scheduleAll();
}

app.whenReady().then(async () => {
  await initSettings(); // API key and courses folder
  registerIpc({
    getWindow: () => mainWindow,
    tracker,
    organizeAll: () => void organizer.scheduleAll(),
    coursesRootChanged: () => {
      tracker.setCourse(null);
      void watchCurrentRoot().then(() => mainWindow?.webContents.send(IPC.libraryChanged, null));
    },
  });
  await watchCurrentRoot();
  createWindow();
  tracker.start();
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
