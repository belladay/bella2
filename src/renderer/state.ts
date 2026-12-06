// App state shared by every screen.

interface ChatMessage {
  role: "user" | "bella" | "error";
  text: string;
}

export type View = "course" | "calendar" | "overview" | "settings";
export type Tab = "files" | "homework" | "grades" | "announcements";

export const state = {
  view: "course" as View,
  tab: "files" as Tab,
  courses: [] as string[],
  files: [] as BellaCourseFile[],
  course: null as string | null,
  file: null as string | null,
  busy: false,
  homework: [] as BellaHomework[],
  allHomework: [] as BellaHomework[],
  announcements: [] as BellaAnnouncement[],
  recentAnnouncements: [] as BellaAnnouncement[],
  syllabus: undefined as string | undefined,
  grades: null as null | { grades: { target?: number; assessments: BellaAssessment[] }; summary: BellaGradeSummary },
  openAssessment: null as string | null,
  suggesting: false,
  calMonth: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  /** Day picked on the calendar (YYYY-MM-DD); null shows Upcoming instead. */
  calSelected: null as string | null,
  // Conversation per course/file, kept while the app is open.
  chats: new Map<string, ChatMessage[]>(),
  knownFiles: new Map<string, Set<string>>(),
};

export function chatKey(): string | null {
  return state.course && state.file ? `${state.course}/${state.file}` : null;
}
