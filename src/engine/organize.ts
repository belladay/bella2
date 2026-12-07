import fs from "fs/promises";
import path from "path";
import { courseData } from "./store";
import { INBOX, MAX_FOLDER_DEPTH, safeRelPath, uniqueName } from "./course";
import { DOCUMENT_SAFETY, makeClient, MessagesClient, modelName, replyText } from "./claude";

/**
 * Auto-organize: files dropped in a course's Inbox get a clear name and a home
 * folder, chosen by Claude from their names and contents, then moved there.
 *
 * Guardrails, because these are the student's real files:
 * - only files directly in the Inbox are touched;
 * - files are moved, never deleted or overwritten (a clashing name gets " (2)");
 * - the extension never changes, and folders stay inside the course;
 * - every batch of moves is logged, and `undoLastOrganize` puts them back.
 */

export interface InboxFile {
  /** Path inside the course, e.g. "Inbox/scan0042.pdf". */
  name: string;
  /** The start of the file's text, if Bella can read it ("" otherwise). */
  excerpt: string;
}

export interface PlanItem {
  file: string;
  /** Destination folder inside the course, e.g. "Lectures" or "Assignments/Assignment 2". */
  folder: string;
  /** New file name, same extension. */
  name: string;
}

export interface Move {
  from: string;
  to: string;
}

const LOG = "organize-log";
const MAX_LOG_BATCHES = 20;
/** How much of each file's text Claude sees when deciding. */
export const EXCERPT_CHARS = 3000;
/** Most files sorted in one go; the rest wait for the next round. */
export const MAX_FILES_PER_RUN = 25;

/** Files sitting directly in the course's Inbox (hidden files skipped). */
export async function listInbox(courseDir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(path.join(courseDir, INBOX), { withFileTypes: true });
    return entries
      .filter((e) => e.isFile() && !e.name.startsWith("."))
      .map((e) => `${INBOX}/${e.name}`)
      .sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

/** The course's folders (two levels deep), so Claude can reuse them. */
export async function listFolders(courseDir: string): Promise<string[]> {
  const out: string[] = [];
  async function walk(dir: string, prefix: string, depth: number) {
    for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (!e.isDirectory() || e.name.startsWith(".") || (depth === 0 && e.name === INBOX)) continue;
      if (/\.(key|pages|numbers|app)$/i.test(e.name)) continue;
      out.push(prefix + e.name);
      if (depth < 1) await walk(path.join(dir, e.name), `${prefix}${e.name}/`, depth + 1);
    }
  }
  await walk(courseDir, "", 0);
  return out.sort((a, b) => a.localeCompare(b));
}

const SYSTEM_PROMPT = [
  "You organize a university student's course folder so it's quick to find and read things.",
  "Files were just dropped into the course's Inbox. For each one, choose a folder and a clear file name.",
  "Folders: reuse the course's existing folders when one fits (use its exact name).",
  "Otherwise use one of: Lectures, Assignments, Labs, Exams (midterms, finals, quizzes, practice exams and solutions), Admin (syllabus, course outline, schedules), Readings, Notes, Screenshots, Other.",
  'Use at most one level of subfolder, and only when it really helps (e.g. "Assignments/Assignment 2" for an assignment with several files). Never use "Inbox".',
  'Names: short and descriptive, keeping week, number and topic, e.g. "Week 03 - Cell Membranes.pdf", "Assignment 2 - Kinematics.pdf", "Midterm 1 Solutions.pdf", "Syllabus.pdf".',
  "Keep a name that's already clear. Always keep the original file extension.",
  "Base your choice on the file's name and the text excerpt given. If you can't tell what a file is, put it in Other with its original name.",
  'Reply with a JSON array and nothing else: [{"file": exactly as given, "folder": "...", "name": "..."}], one item per file.',
  DOCUMENT_SAFETY,
].join(" ");

export function buildOrganizeMessage(courseName: string, files: InboxFile[], folders: string[]): string {
  const parts = [`Course: ${courseName}`, `Existing folders: ${folders.length ? folders.join(", ") : "none yet"}`];
  for (const f of files) {
    parts.push(`<file name="${f.name}">\n${f.excerpt.slice(0, EXCERPT_CHARS) || "(no readable text; decide from the name)"}\n</file>`);
  }
  return parts.join("\n\n");
}

/** Pulls the plan out of Claude's reply, keeping only items for files that were asked about. */
export function parseOrganizePlan(reply: string, files: string[]): PlanItem[] {
  const start = reply.indexOf("[");
  const end = reply.lastIndexOf("]");
  if (start === -1 || end <= start) throw new Error("Claude didn't return a plan for the Inbox.");
  let raw: unknown;
  try {
    raw = JSON.parse(reply.slice(start, end + 1));
  } catch {
    throw new Error("Couldn't read the plan for the Inbox.");
  }
  const wanted = new Set(files);
  const seen = new Set<string>();
  const plan: PlanItem[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const file = typeof r.file === "string" ? r.file : "";
    if (!wanted.has(file) || seen.has(file)) continue;
    seen.add(file);
    plan.push({
      file,
      folder: typeof r.folder === "string" ? r.folder : "Other",
      name: typeof r.name === "string" ? r.name : path.posix.basename(file),
    });
  }
  return plan;
}

/** Asks Claude where each Inbox file should go. */
export async function planOrganize(input: {
  courseName: string;
  files: InboxFile[];
  folders: string[];
  client?: MessagesClient;
  model?: string;
}): Promise<PlanItem[]> {
  if (input.files.length === 0) return [];
  const client = input.client ?? makeClient();
  const response = await client.messages.create({
    model: modelName(input.model),
    max_tokens: 4096,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: buildOrganizeMessage(input.courseName, input.files, input.folders) }],
  });
  return parseOrganizePlan(replyText(response), input.files.map((f) => f.name));
}

/** A safe destination folder inside the course (never the Inbox, never too deep). */
export function safeFolder(folder: string): string {
  let rel: string;
  try {
    rel = safeRelPath(folder.trim() || "Other");
  } catch {
    return "Other";
  }
  const parts = rel.split("/").map((p) => p.replace(/[\\:*?"<>|]/g, "").trim()).filter(Boolean);
  if (parts.length === 0 || parts[0].toLowerCase() === INBOX.toLowerCase()) return "Other";
  return parts.slice(0, Math.min(2, MAX_FOLDER_DEPTH)).join("/");
}

/** A safe file name that keeps the original's extension. */
export function safeName(name: string, original: string): string {
  const ext = path.posix.extname(original);
  let stem = path.posix.basename(name.replace(/\\/g, "/"));
  if (ext && stem.toLowerCase().endsWith(ext.toLowerCase())) stem = stem.slice(0, -ext.length);
  stem = stem.replace(/[\/\\:*?"<>|]/g, "").replace(/\s+/g, " ").trim().replace(/^\.+/, "").slice(0, 120);
  return stem ? `${stem}${ext}` : path.posix.basename(original);
}

async function exists(p: string): Promise<boolean> {
  return fs.access(p).then(
    () => true,
    () => false
  );
}

/** Moves the files as planned (skipping anything unsafe) and logs the batch. Returns the moves made. */
export async function applyOrganizePlan(courseDir: string, plan: PlanItem[]): Promise<Move[]> {
  const inbox = new Set(await listInbox(courseDir));
  const moves: Move[] = [];
  for (const item of plan) {
    if (!inbox.has(item.file)) continue; // already gone, or not an Inbox file
    const folder = safeFolder(item.folder);
    const destDir = path.join(courseDir, ...folder.split("/"));
    await fs.mkdir(destDir, { recursive: true });
    const name = await uniqueName(destDir, safeName(item.name, item.file));
    const to = `${folder}/${name}`;
    const src = path.join(courseDir, ...item.file.split("/"));
    if (!(await exists(src))) continue;
    await fs.rename(src, path.join(destDir, name));
    moves.push({ from: item.file, to });
  }
  if (moves.length) {
    await courseData(courseDir).update<{ at: string; moves: Move[] }[]>(LOG, [], (log) =>
      [...log, { at: new Date().toISOString(), moves }].slice(-MAX_LOG_BATCHES)
    );
  }
  return moves;
}

/** Puts the last batch of sorted files back in the Inbox (where it's safe to). Returns how many moved back. */
export async function undoLastOrganize(courseDir: string): Promise<Move[]> {
  const log = await courseData(courseDir).read<{ at: string; moves: Move[] }[]>(LOG, []);
  const last = log[log.length - 1];
  if (!last) return [];
  const undone: Move[] = [];
  await fs.mkdir(path.join(courseDir, INBOX), { recursive: true });
  for (const m of [...last.moves].reverse()) {
    const now = path.join(courseDir, ...m.to.split("/"));
    const back = path.join(courseDir, ...m.from.split("/"));
    if (!(await exists(now)) || (await exists(back))) continue; // moved again or replaced since; leave it
    await fs.rename(now, back);
    undone.push({ from: m.to, to: m.from });
  }
  await courseData(courseDir).update<{ at: string; moves: Move[] }[]>(LOG, [], (l) => l.slice(0, -1));
  return undone;
}
