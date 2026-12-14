export interface CourseFile {
  /** Path inside the course folder, e.g. "Lectures/week1.pdf". */
  name: string;
  sizeBytes: number;
  /** "doc" is any non-PDF document Bella can read; "unreadable" is a file type it can't. */
  kind: "pdf" | "doc" | "image" | "unreadable";
  /** Short type tag for non-PDF documents, e.g. "Word", "Slides". */
  label?: string;
  /** Suspicious lines found by the prompt-injection scan. */
  warnings?: string[];
  /** Why a readable-looking file couldn't be read (damaged, password-protected...). */
  error?: string;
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
  renameCourse: "bella:rename-course",
  trashCourse: "bella:trash-course",
  courseMenu: "bella:course-menu",
  pickFiles: "bella:pick-files",
  importFiles: "bella:import-files",
  openFile: "bella:open-file",
  trashFile: "bella:trash-file",
  gradesLoad: "bella:grades-load",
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
  courseDetails: "bella:course-details",
  fillDetails: "bella:fill-details",
  updateDetails: "bella:update-details",
  contactAdd: "bella:contact-add",
  contactUpdate: "bella:contact-update",
  contactDelete: "bella:contact-delete",
  courseColors: "bella:course-colors",
  allContacts: "bella:all-contacts",
  undoOrganize: "bella:undo-organize",
  showMenu: "bella:show-menu",
  confirm: "bella:confirm",
  folderSummary: "bella:folder-summary",
  topicsLoad: "bella:topics-load",
  topicsFill: "bella:topics-fill",
  topicsSet: "bella:topics-set",
  flashcards: "bella:flashcards",
  setFocusCourse: "bella:set-focus-course",
  progressLoad: "bella:progress-load",
  progressAward: "bella:progress-award",
  progressChanged: "bella:progress-changed",
  organized: "bella:organized",
} as const;
