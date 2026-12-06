// Types for the API the preload script exposes on window.bella.
interface BellaCourseFile {
  name: string;
  sizeBytes: number;
  kind: "pdf" | "image";
}

interface BellaAskResult {
  ok: boolean;
  answer?: string;
  error?: string;
  fromCache?: boolean;
}

interface BellaHomework {
  id: string;
  title: string;
  dueDate: string; // YYYY-MM-DD
  dueTime?: string; // HH:MM
  notes?: string;
  done: boolean;
  createdAt: string;
  course?: string; // set in the all-courses list
}

interface BellaNewHomework {
  title: string;
  dueDate: string;
  dueTime?: string;
  notes?: string;
}

interface BellaSavedMessage {
  role: "user" | "bella" | "error";
  text: string;
  at: string;
}

interface BellaAnnouncement {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  createdAt: string;
  course?: string; // set in the all-courses list
}

interface BellaSuggestedTask {
  title: string;
  dueDate: string | null;
  dueTime?: string;
  notes?: string;
}

interface BellaSuggestResult {
  ok: boolean;
  tasks?: BellaSuggestedTask[];
  usedFiles?: string[];
  skippedFiles?: string[];
  error?: string;
}

interface BellaAssessment {
  id: string;
  name: string;
  weight: number;
  score?: number;
  outOf?: number;
  feedback?: string;
  createdAt: string;
}

interface BellaGradeSummary {
  current: number | null;
  earned: number;
  gradedWeight: number;
  totalWeight: number;
  remainingWeight: number;
  neededForTarget: number | null;
  target?: number;
}

interface BellaOverviewCourse {
  course: string;
  grade: BellaGradeSummary;
  study: {
    todaySeconds: number;
    weekSeconds: number;
    totalSeconds: number;
    weekQuestions: number;
    last7: { date: string; seconds: number }[];
  };
  openHomework: number;
  nextDue: { title: string; dueDate: string; dueTime?: string } | null;
}

interface BellaImportRow {
  grade: { name: string; score?: number; outOf?: number; weight?: number; feedback?: string };
  action: "add" | "update";
  matchId?: string;
  matchName?: string;
}

interface BellaKeyStatus {
  source: "saved" | "env" | null;
  hint?: string;
}

interface BellaSettingsStatus {
  key: BellaKeyStatus;
  coursesRoot: string;
  setupDone: boolean;
}

interface BellaApi {
  readGrades(course: string, fileName: string): Promise<{ ok: boolean; rows?: BellaImportRow[]; error?: string }>;
  pasteScreenshot(course: string, png?: Uint8Array): Promise<string>;
  imageDataUrl(course: string, fileName: string): Promise<string | null>;
  setActiveCourse(course: string | null): Promise<void>;
  overview(): Promise<BellaOverviewCourse[]>;
  grades: {
    load(course: string): Promise<{ grades: { target?: number; assessments: BellaAssessment[] }; summary: BellaGradeSummary }>;
    all(): Promise<Record<string, BellaGradeSummary>>;
    add(course: string, input: { name: string; weight: number; score?: number; outOf?: number }): Promise<BellaAssessment>;
    update(
      course: string,
      id: string,
      patch: { name?: string; weight?: number; score?: number | null; outOf?: number | null; feedback?: string }
    ): Promise<BellaAssessment>;
    remove(course: string, id: string): Promise<void>;
    setTarget(course: string, target: number | null): Promise<void>;
  };
  createCourse(name: string): Promise<string>;
  pickPdfs(course: string): Promise<string[]>;
  importPdfs(course: string, paths: string[]): Promise<string[]>;
  openFile(course: string, fileName: string): Promise<void>;
  trashFile(course: string, fileName: string): Promise<void>;
  pathForFile(file: File): string;
  courseInfo(course: string): Promise<{ syllabus?: string }>;
  setSyllabus(course: string, fileName: string | null): Promise<{ syllabus?: string }>;
  suggestTasks(course: string): Promise<BellaSuggestResult>;
  announcements: {
    list(course: string): Promise<BellaAnnouncement[]>;
    recent(): Promise<BellaAnnouncement[]>;
    add(course: string, input: { title: string; body?: string }): Promise<BellaAnnouncement>;
    setPinned(course: string, id: string, pinned: boolean): Promise<void>;
    remove(course: string, id: string): Promise<void>;
  };
  settings: {
    status(): Promise<BellaSettingsStatus>;
    saveKey(key: string | null): Promise<BellaKeyStatus>;
    /** Opens a folder picker; returns the new courses folder, or null if cancelled. */
    chooseCoursesDir(): Promise<string | null>;
    finishSetup(): Promise<void>;
  };
  chat: {
    load(course: string, fileName: string): Promise<BellaSavedMessage[]>;
    clear(course: string, fileName: string): Promise<void>;
  };
  homework: {
    list(course: string): Promise<BellaHomework[]>;
    all(): Promise<BellaHomework[]>;
    add(course: string, input: BellaNewHomework): Promise<BellaHomework>;
    update(course: string, id: string, patch: Partial<BellaHomework>): Promise<BellaHomework>;
    remove(course: string, id: string): Promise<void>;
  };
  getCoursesRoot(): Promise<string>;
  listCourses(): Promise<string[]>;
  listFiles(course: string): Promise<BellaCourseFile[]>;
  ask(course: string, fileName: string, question: string): Promise<BellaAskResult>;
  openCoursesFolder(): Promise<void>;
  onLibraryChanged(callback: (course: string | null) => void): void;
}

interface Window {
  bella: BellaApi;
}
