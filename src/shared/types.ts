export interface CourseFile {
  name: string;
  sizeBytes: number;
}

export interface AskResult {
  ok: boolean;
  answer?: string;
  error?: string;
  fromCache?: boolean;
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
} as const;
