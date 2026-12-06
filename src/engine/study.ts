import { dataPath, readJson, writeJson } from "./store";

/**
 * Study time per course, saved at <course>/.bella/study.json as one entry per day:
 * seconds of active time with the course open, and questions asked.
 */
export interface StudyDay {
  seconds: number;
  questions: number;
}

export interface StudyLog {
  days: Record<string, StudyDay>;
}

export interface StudySummary {
  todaySeconds: number;
  weekSeconds: number;
  totalSeconds: number;
  weekQuestions: number;
  /** Last 7 days, oldest first. */
  last7: { date: string; seconds: number }[];
}

function studyPath(courseDir: string): string {
  return dataPath(courseDir, "study.json");
}

export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export async function loadStudy(courseDir: string): Promise<StudyLog> {
  const data = await readJson<Partial<StudyLog>>(studyPath(courseDir), {});
  return { days: data.days ?? {} };
}

export async function addStudy(courseDir: string, date: string, add: Partial<StudyDay>): Promise<void> {
  const log = await loadStudy(courseDir);
  const day = log.days[date] ?? { seconds: 0, questions: 0 };
  day.seconds += Math.max(0, Math.round(add.seconds ?? 0));
  day.questions += Math.max(0, Math.round(add.questions ?? 0));
  log.days[date] = day;
  await writeJson(studyPath(courseDir), log);
}

export function summarizeStudy(log: StudyLog, today: Date = new Date()): StudySummary {
  const last7: { date: string; seconds: number }[] = [];
  let weekSeconds = 0;
  let weekQuestions = 0;
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const key = isoDate(d);
    const day = log.days[key];
    last7.push({ date: key, seconds: day?.seconds ?? 0 });
    weekSeconds += day?.seconds ?? 0;
    weekQuestions += day?.questions ?? 0;
  }
  const totalSeconds = Object.values(log.days).reduce((sum, d) => sum + d.seconds, 0);
  return { todaySeconds: last7[6].seconds, weekSeconds, totalSeconds, weekQuestions, last7 };
}
