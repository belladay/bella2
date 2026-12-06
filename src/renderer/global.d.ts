// Types for the API the preload script exposes on window.bella.
interface BellaCourseFile {
  name: string;
  sizeBytes: number;
}

interface BellaAskResult {
  ok: boolean;
  answer?: string;
  error?: string;
  fromCache?: boolean;
}

interface BellaApi {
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
