import { courseData } from "./store";
import { DOCUMENT_SAFETY, makeClient, MessagesClient, modelName, replyText } from "./claude";

/**
 * Folder summaries: one study summary that covers everything in a folder's
 * files, citing which file each part comes from. Saved under
 * "summaries/<folder>" with the files' sizes and times, so it's reused until a
 * file is added, changed or removed.
 */

export interface SummaryDoc {
  fileName: string;
  text: string;
  /** Size and modified time, to tell when the saved summary is out of date. */
  stamp: string;
}

export interface SavedSummary {
  folder: string;
  summary: string;
  at: string;
  /** file -> stamp, for the files the summary was written from. */
  sources: Record<string, string>;
}

/** Up to this much text goes into a single summary call; bigger folders are summarized file by file first. */
export const ONE_CALL_CHARS = 300_000;
const PER_FILE_CHARS = 150_000;

const RULES = [
  "Cover everything: every topic, definition, formula, method, example and date in the material, not just the highlights.",
  'Organize it by topic with markdown headings ("## Topic"), bullet points, and **bold** key terms. Keep formulas exact.',
  "After each section, cite the file(s) it comes from in parentheses, exactly as named, e.g. (Lectures/Week 3.pptx).",
  "Use ONLY the material given; don't add outside facts.",
  DOCUMENT_SAFETY,
].join(" ");

const FOLDER_PROMPT = `You write complete study summaries of a folder of university course files. ${RULES}`;
const FILE_PROMPT = `You write complete study notes for one university course file. ${RULES}`;
const COMBINE_PROMPT = `You merge study notes from several files of one course folder into one complete, well-organized summary. Keep every point and every citation; merge duplicates. ${RULES}`;

const summaryKey = (folder: string) => `summaries/${folder}`;

export function loadSummary(courseDir: string, folder: string): Promise<SavedSummary | null> {
  return courseData(courseDir).read<SavedSummary | null>(summaryKey(folder), null);
}

/** True when the folder's files differ from the ones the summary was written from. */
export function isStale(saved: SavedSummary, docs: Pick<SummaryDoc, "fileName" | "stamp">[]): boolean {
  const now = Object.fromEntries(docs.map((d) => [d.fileName, d.stamp]));
  const a = Object.keys(saved.sources);
  const b = Object.keys(now);
  return a.length !== b.length || b.some((f) => saved.sources[f] !== now[f]);
}

function documents(docs: { fileName: string; text: string }[], cap: number): string {
  return docs.map((d) => `<document name="${d.fileName}">\n${d.text.slice(0, cap)}\n</document>`).join("\n\n");
}

async function ask(client: MessagesClient, system: string, content: string, model?: string): Promise<string> {
  const response = await client.messages.create({ model: modelName(model), max_tokens: 8000, system, messages: [{ role: "user", content }] });
  return replyText(response);
}

/** Writes the summary (one call, or per file then merged for big folders) and saves it. */
export async function summarizeFolder(input: {
  courseDir: string;
  courseName: string;
  folder: string;
  docs: SummaryDoc[];
  client?: MessagesClient;
  model?: string;
}): Promise<SavedSummary> {
  const docs = input.docs.filter((d) => d.text.trim());
  if (docs.length === 0) throw new Error("There's no readable text in this folder's files yet.");
  const client = input.client ?? makeClient();
  const header = `Course: ${input.courseName}\nFolder: ${input.folder}`;
  const total = docs.reduce((n, d) => n + d.text.length, 0);

  let summary: string;
  if (total <= ONE_CALL_CHARS) {
    summary = await ask(client, FOLDER_PROMPT, `${header}\n\n${documents(docs, ONE_CALL_CHARS)}`, input.model);
  } else {
    const notes: { fileName: string; text: string }[] = [];
    for (const d of docs) {
      notes.push({ fileName: `notes on ${d.fileName}`, text: await ask(client, FILE_PROMPT, `${header}\n\n${documents([d], PER_FILE_CHARS)}`, input.model) });
    }
    summary = await ask(client, COMBINE_PROMPT, `${header}\n\n${documents(notes, ONE_CALL_CHARS)}`, input.model);
  }

  const saved: SavedSummary = {
    folder: input.folder,
    summary,
    at: new Date().toISOString(),
    sources: Object.fromEntries(input.docs.map((d) => [d.fileName, d.stamp])),
  };
  await courseData(input.courseDir).write(summaryKey(input.folder), saved);
  return saved;
}
