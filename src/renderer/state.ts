// App state shared by every screen.

interface ChatMessage {
  role: "user" | "bella" | "error";
  text: string;
}

export type View = "today" | "focus" | "course" | "calendar" | "overview" | "settings" | "contacts" | "assignment" | "summary";
export type Tab = "files" | "topics" | "homework" | "grades" | "announcements";

export const state = {
  view: "course" as View,
  // Courses open on Homework; after that, switching courses keeps whichever tab you were on.
  tab: "homework" as Tab,
  courses: [] as string[],
  files: [] as BellaCourseFile[],
  course: null as string | null,
  file: null as string | null,
  busy: false,
  homework: [] as BellaHomework[],
  allHomework: [] as BellaHomework[],
  announcements: [] as BellaAnnouncement[],
  topics: null as BellaTopics | null,
  recentAnnouncements: [] as BellaAnnouncement[],
  syllabus: undefined as string | undefined,
  /** True when Bella guessed the syllabus from file names (you can change it). */
  syllabusGuessed: false,
  grades: null as null | { grades: { target?: number; assessments: BellaAssessment[] }; summary: BellaGradeSummary },
  openAssessment: null as string | null,
  suggesting: false,
  calMonth: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  /** Day picked on the calendar (YYYY-MM-DD); null shows Upcoming instead. */
  calSelected: null as string | null,
  // Conversation per course, kept while the app is open.
  chats: new Map<string, ChatMessage[]>(),
  knownFiles: new Map<string, Set<string>>(),
  /** Colours picked in course details; courses without one get a palette colour. */
  courseColors: {} as Record<string, string>,
  /** True while the course details panel is shown in place of the chat. */
  showDetails: false,
  /** The assignment whose page is open, and the view to go back to. */
  assignment: null as null | { course: string; id: string },
  previousView: "course" as View,
};

/** Chats are per course: every question searches the whole course. */
export function chatKey(): string | null {
  return state.course;
}
