import { DEFAULT_MODEL, makeClient, MessagesClient } from "./ask";

/**
 * Recommended tasks: Claude reads the syllabus (plus other course PDFs that fit)
 * and pulls out readings, problem sets, labs, exams and other to-dos.
 */
export interface SuggestedTask {
  title: string;
  /** YYYY-MM-DD, or null when the material doesn't give a date. */
  dueDate: string | null;
  /** HH:MM (24h), when the material gives a time. */
  dueTime?: string;
  /** Where it came from or extra detail, kept short. */
  notes?: string;
}

export interface SourceDoc {
  fileName: string;
  text: string;
  isSyllabus: boolean;
}

export interface SuggestInput {
  courseName: string;
  docs: SourceDoc[];
  existingTitles: string[];
  today: string; // YYYY-MM-DD
  client?: MessagesClient;
  model?: string;
}

/** Rough cap on how much course text goes into one call (no chunking yet). */
export const MAX_SOURCE_CHARS = 400_000;

const SYSTEM_PROMPT = [
  "You help a university student plan their coursework.",
  "From the course documents provided, list the concrete tasks the student should do:",
  "readings, problem sets, assignments, labs, projects, quizzes and exams to prepare for.",
  "Use ONLY what the documents say. Do not invent tasks or dates.",
  "Reply with a JSON array and nothing else. Each item is an object with:",
  '"title" (short, specific, e.g. "Problem set 3 (sections 4.1-4.3)"),',
  '"dueDate" (YYYY-MM-DD, or null if the documents give no date),',
  '"dueTime" (HH:MM 24h, only if a time is given), and',
  '"notes" (optional, one short line such as which document or week it comes from).',
  "If a date has no year, pick the year that puts it in the term around today's date.",
  "Skip tasks that match the student's existing homework list. Order the array by due date, undated last.",
].join(" ");

/** Picks which documents to send: the syllabus first, then others until the size cap. */
export function pickSources(docs: SourceDoc[], maxChars = MAX_SOURCE_CHARS) {
  const ordered = [...docs].sort((a, b) => Number(b.isSyllabus) - Number(a.isSyllabus));
  const used: SourceDoc[] = [];
  const skipped: string[] = [];
  let total = 0;
  for (const d of ordered) {
    if (!d.text.trim()) continue;
    if (total + d.text.length > maxChars && used.length > 0) {
      skipped.push(d.fileName);
      continue;
    }
    used.push(d);
    total += d.text.length;
  }
  return { used, skipped };
}

export function buildSuggestMessage(input: Omit<SuggestInput, "client" | "model">, docs: SourceDoc[]): string {
  const parts = [`Course: ${input.courseName}`, `Today's date: ${input.today}`];
  parts.push(
    input.existingTitles.length
      ? `Existing homework (skip these):\n${input.existingTitles.map((t) => `- ${t}`).join("\n")}`
      : "Existing homework: none"
  );
  for (const d of docs) {
    parts.push(`<document name="${d.fileName}"${d.isSyllabus ? ' role="syllabus"' : ""}>\n${d.text}\n</document>`);
  }
  return parts.join("\n\n");
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Pulls the JSON array out of Claude's reply and keeps only well-formed tasks. */
export function parseSuggestions(reply: string): SuggestedTask[] {
  const start = reply.indexOf("[");
  const end = reply.lastIndexOf("]");
  if (start === -1 || end <= start) throw new Error("Claude didn't return a task list. Try again.");
  let raw: unknown;
  try {
    raw = JSON.parse(reply.slice(start, end + 1));
  } catch {
    throw new Error("Couldn't read the suggested tasks. Try again.");
  }
  if (!Array.isArray(raw)) throw new Error("Couldn't read the suggested tasks. Try again.");

  const tasks: SuggestedTask[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const title = typeof r.title === "string" ? r.title.trim() : "";
    if (!title) continue;
    const dueDate = typeof r.dueDate === "string" && DATE_RE.test(r.dueDate) ? r.dueDate : null;
    const task: SuggestedTask = { title: title.slice(0, 200), dueDate };
    if (dueDate && typeof r.dueTime === "string" && TIME_RE.test(r.dueTime)) task.dueTime = r.dueTime;
    if (typeof r.notes === "string" && r.notes.trim()) task.notes = r.notes.trim().slice(0, 300);
    tasks.push(task);
  }
  return tasks;
}

export async function suggestTasks(input: SuggestInput) {
  const { used, skipped } = pickSources(input.docs);
  if (used.length === 0) throw new Error("No readable text in this course's PDFs yet.");
  const client = input.client ?? makeClient();
  const response = await client.messages.create({
    model: input.model ?? process.env.BELLA_MODEL ?? DEFAULT_MODEL,
    max_tokens: 4096,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: buildSuggestMessage(input, used) }],
  });
  const reply = response.content
    .filter((b) => b.type === "text" && b.text)
    .map((b) => b.text)
    .join("\n");
  return { tasks: parseSuggestions(reply), usedFiles: used.map((d) => d.fileName), skippedFiles: skipped };
}
