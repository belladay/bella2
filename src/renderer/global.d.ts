// Types for the API the preload script exposes on window.bella.
interface BellaCourseFile {
  name: string;
  sizeBytes: number;
  kind: "pdf" | "doc" | "image" | "unreadable";
  label?: string;
  warnings?: string[];
  error?: string;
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
  description?: string;
  done: boolean;
  createdAt: string;
  course?: string; // set in the all-courses list
}

interface BellaNewHomework {
  title: string;
  dueDate: string;
  dueTime?: string;
  notes?: string;
  description?: string;
}

/** One item in a native popup menu (see showMenu). */
interface BellaMenuItem {
  id: string;
  label: string;
  /** Draw a divider line above this item. */
  separatorBefore?: boolean;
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

interface BellaContact {
  id: string;
  name: string;
  role?: string;
  email?: string;
  phone?: string;
  office?: string;
  officeHours?: string;
  fromSyllabus?: boolean;
}

interface BellaCourseDetails {
  color?: string;
  description?: string;
  descriptionFromSyllabus?: boolean;
  contacts: BellaContact[];
  filledFrom?: string;
  /** The syllabus in use (picked or guessed), if any. */
  syllabus?: string | null;
}

type BellaContactFields = Partial<Omit<BellaContact, "id" | "fromSyllabus">>;

interface BellaTopic {
  id: string;
  label: string;
  title: string;
  /** Set when a chat question matched this topic. */
  asked?: boolean;
  /** Your own tick or untick; wins over asked. */
  manual?: boolean;
}

interface BellaTopics {
  topics: BellaTopic[];
  filledFrom?: string;
  /** The syllabus in use, if any (only on load). */
  syllabus?: string | null;
}

interface BellaFlashcard {
  q: string;
  a: string;
  source?: string;
}

interface BellaProgress {
  xp: number;
  todayXp: number;
  level: number;
  levelInto: number;
  levelNeed: number;
  streak: number;
  restDays: number;
  doneToday: boolean;
  week: { date: string; state: "active" | "rest" | "missed" | "open" }[];
  badges: { id: string; name: string; how: string; earned?: string }[];
  /** Badges reached just now (streak badges are checked on load). */
  newBadges: string[];
}

interface BellaApi {
  progress: {
    load(): Promise<BellaProgress>;
    award(kind: "card" | "round"): Promise<void>;
  };
  onProgress(callback: (info: { gained: number; newBadges: string[] }) => void): void;
  flashcards(course: string, topic: string | null): Promise<{ ok: boolean; cards?: BellaFlashcard[]; error?: string }>;
  setFocusCourse(course: string | null): Promise<void>;
  topics: {
    load(course: string): Promise<BellaTopics>;
    fill(course: string): Promise<{ ok: boolean; topics?: BellaTopics; error?: string }>;
    set(course: string, id: string, studied: boolean | null): Promise<BellaTopics>;
  };
  details: {
    load(course: string): Promise<BellaCourseDetails>;
    fill(course: string): Promise<{ ok: boolean; details?: BellaCourseDetails; error?: string }>;
    update(course: string, patch: { color?: string | null; description?: string }): Promise<BellaCourseDetails>;
    addContact(course: string, input: BellaContactFields & { name: string }): Promise<BellaContact>;
    updateContact(course: string, id: string, patch: BellaContactFields): Promise<BellaContact>;
    removeContact(course: string, id: string): Promise<void>;
    colors(): Promise<Record<string, string>>;
    allContacts(): Promise<{ course: string; contacts: BellaContact[] }[]>;
  };
  readGrades(course: string, fileName: string): Promise<{ ok: boolean; rows?: BellaImportRow[]; error?: string }>;
  pasteScreenshot(course: string, png?: Uint8Array): Promise<string>;
  imageDataUrl(course: string, fileName: string): Promise<string | null>;
  setActiveCourse(course: string | null): Promise<void>;
  overview(): Promise<BellaOverviewCourse[]>;
  grades: {
    load(course: string): Promise<{ grades: { target?: number; assessments: BellaAssessment[] }; summary: BellaGradeSummary }>;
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
  renameCourse(oldName: string, newName: string): Promise<string>;
  /** Asks to confirm, then moves the course to the Trash. True if it was trashed. */
  trashCourse(course: string): Promise<boolean>;
  /** Shows the native course menu; resolves with the choice. */
  courseMenu(course: string): Promise<"rename" | "trash" | null>;
  pickFiles(course: string): Promise<string[]>;
  importFiles(course: string, paths: string[]): Promise<string[]>;
  openFile(course: string, fileName: string): Promise<void>;
  trashFile(course: string, fileName: string): Promise<void>;
  pathForFile(file: File): string;
  courseInfo(course: string): Promise<{ syllabus?: string; syllabusGuessed?: boolean }>;
  setSyllabus(course: string, fileName: string | null): Promise<{ syllabus?: string; syllabusGuessed?: boolean }>;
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
    load(course: string): Promise<BellaSavedMessage[]>;
    clear(course: string): Promise<void>;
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
  /** Asks about the whole course; focusFile is the file the student has open, if any. */
  ask(course: string, question: string, focusFile: string | null): Promise<BellaAskResult>;
  openCoursesFolder(): Promise<void>;
  onLibraryChanged(callback: (course: string | null) => void): void;
  /** Shows a native popup menu at the mouse; resolves with the picked item's id, or null. */
  showMenu(items: BellaMenuItem[]): Promise<string | null>;
  /** Native "Are you sure?" box; resolves true if confirmed. */
  confirm(opts: { message: string; detail?: string; confirmLabel?: string }): Promise<boolean>;
  /** A study summary of everything in a folder; reuses the saved one unless refresh is true. */
  folderSummary(
    course: string,
    folder: string,
    refresh?: boolean
  ): Promise<{ ok: boolean; summary?: string; at?: string; stale?: boolean; fileCount?: number; error?: string }>;
  /** Puts the last batch of auto-sorted files back in the Inbox; returns how many. */
  undoOrganize(course: string): Promise<number>;
  onOrganized(callback: (info: { course: string; count: number }) => void): void;
}

interface Window {
  bella: BellaApi;
}
