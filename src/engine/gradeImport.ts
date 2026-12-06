import { DEFAULT_MODEL, imageBlock, ImageInput, makeClient, MessagesClient } from "./ask";
import { Assessment } from "./grades";

/**
 * Reads grades off a screenshot (e.g. a Brightspace grades page): Claude lists
 * each graded item, and we match them to assessments you already have so a
 * re-import updates marks instead of making duplicates.
 */
export interface ImportedGrade {
  name: string;
  score?: number;
  outOf?: number;
  /** Percent of the final grade, when the screenshot shows it. */
  weight?: number;
  feedback?: string;
}

export interface ImportRow {
  grade: ImportedGrade;
  action: "add" | "update";
  /** The existing assessment this updates. */
  matchId?: string;
  matchName?: string;
}

const SYSTEM_PROMPT = [
  "You read a screenshot of a student's grades page and list each grade item.",
  "Use ONLY what is visible. Do not guess marks, weights or feedback.",
  "Reply with a JSON array and nothing else. Each item is an object with:",
  '"name" (the grade item name as shown),',
  '"score" and "outOf" (the points earned and possible, as numbers, only if shown),',
  '"weight" (the percent of the final grade the item is worth, as a number, only if shown,',
  'e.g. a "Weight Achieved" of 21.25 / 25 means weight 25), and',
  '"feedback" (any comment text shown for that item).',
  "Skip category headers, totals and final-grade rows. Skip items with no mark yet unless a weight is shown.",
].join(" ");

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);

export function parseImportedGrades(reply: string): ImportedGrade[] {
  const start = reply.indexOf("[");
  const end = reply.lastIndexOf("]");
  if (start === -1 || end <= start) throw new Error("Couldn't find any grades in that screenshot.");
  let raw: unknown;
  try {
    raw = JSON.parse(reply.slice(start, end + 1));
  } catch {
    throw new Error("Couldn't read the grades from that screenshot. Try again.");
  }
  if (!Array.isArray(raw)) throw new Error("Couldn't read the grades from that screenshot. Try again.");
  const out: ImportedGrade[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const name = typeof r.name === "string" ? r.name.trim().slice(0, 120) : "";
    if (!name) continue;
    const g: ImportedGrade = { name };
    const score = num(r.score);
    const outOf = num(r.outOf);
    if (score !== undefined && outOf !== undefined && outOf > 0) {
      g.score = score;
      g.outOf = outOf;
    }
    const weight = num(r.weight);
    if (weight !== undefined && weight <= 100) g.weight = weight;
    if (typeof r.feedback === "string" && r.feedback.trim()) g.feedback = r.feedback.trim().slice(0, 2000);
    out.push(g);
  }
  return out;
}

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** Matches imported grades to existing assessments by name. */
export function planImport(existing: Assessment[], grades: ImportedGrade[]): ImportRow[] {
  const byName = new Map(existing.map((a) => [normalize(a.name), a]));
  return grades.map((grade) => {
    const match = byName.get(normalize(grade.name));
    return match
      ? { grade, action: "update" as const, matchId: match.id, matchName: match.name }
      : { grade, action: "add" as const };
  });
}

export async function readGradesFromImage(input: {
  image: ImageInput;
  existing: Assessment[];
  client?: MessagesClient;
  model?: string;
}): Promise<ImportRow[]> {
  const client = input.client ?? makeClient();
  const response = await client.messages.create({
    model: input.model ?? process.env.BELLA_MODEL ?? DEFAULT_MODEL,
    max_tokens: 4096,
    system: SYSTEM_PROMPT,
    messages: [
      { role: "user", content: [imageBlock(input.image), { type: "text", text: "List the grade items in this screenshot." }] },
    ],
  });
  const reply = response.content
    .filter((b) => b.type === "text" && b.text)
    .map((b) => b.text)
    .join("\n");
  return planImport(input.existing, parseImportedGrades(reply));
}
