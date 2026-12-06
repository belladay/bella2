export interface CourseFile {
  name: string;
  sizeBytes: number;
  kind: "pdf" | "image";
}

export interface AskResult {
  ok: boolean;
  answer?: string;
  error?: string;
  fromCache?: boolean;
}

export interface SuggestResult {
  ok: boolean;
  tasks?: { title: string; dueDate: string | null; dueTime?: string; notes?: string }[];
  usedFiles?: string[];
  skippedFiles?: string[];
  error?: string;
}

export const IPC = {
  getCoursesRoot: "bella:get-courses-root",
  listCourses: "bella:list-courses",
  listFiles: "bella:list-files",
  ask: "bella:ask",
  openCoursesFolder: "bella:open-courses-folder",
  libraryChanged: "bella:library-changed",
  homeworkList: "bella:homework-list",
  homeworkAll: "bella:homework-all",
  homeworkAdd: "bella:homework-add",
  homeworkUpdate: "bella:homework-update",
  homeworkDelete: "bella:homework-delete",
  chatLoad: "bella:chat-load",
  chatClear: "bella:chat-clear",
  annList: "bella:ann-list",
  annRecent: "bella:ann-recent",
  annAdd: "bella:ann-add",
  annPin: "bella:ann-pin",
  annDelete: "bella:ann-delete",
  courseInfo: "bella:course-info",
  setSyllabus: "bella:set-syllabus",
  suggestTasks: "bella:suggest-tasks",
  createCourse: "bella:create-course",
  pickPdfs: "bella:pick-pdfs",
  importPdfs: "bella:import-pdfs",
  openFile: "bella:open-file",
  trashFile: "bella:trash-file",
  gradesLoad: "bella:grades-load",
  gradesAll: "bella:grades-all",
  gradesAdd: "bella:grades-add",
  gradesUpdate: "bella:grades-update",
  gradesDelete: "bella:grades-delete",
  gradesTarget: "bella:grades-target",
  setActiveCourse: "bella:set-active-course",
  overview: "bella:overview",
  pasteScreenshot: "bella:paste-screenshot",
  imageDataUrl: "bella:image-data-url",
  readGrades: "bella:read-grades",
  settingsStatus: "bella:settings-status",
  saveKey: "bella:save-key",
  chooseCoursesDir: "bella:choose-courses-dir",
  finishSetup: "bella:finish-setup",
} as const;
