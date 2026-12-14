import { CourseDoc, pickCourseContext } from "./courseAsk";
import { DOCUMENT_SAFETY, makeClient, MessagesClient, modelName, replyText } from "./claude";

/**
 * Flashcards for a focus session, made from the course's own files.
 * Not saved: each session asks for a fresh deck.
 */
export interface Flashcard {
  q: string;
  a: string;
  /** The course file the card came from, e.g. "Lectures/Week 3.pptx". */
  source?: string;
}

export const DECK_SIZE = 8;
/** Smaller than the chat's budget: a deck needs the key ideas, not every page. */
const CONTEXT_CHARS = 120_000;

const SYSTEM_PROMPT = [
  "You make study flashcards for a university student from their own course files.",
  "Use ONLY facts from the files. Each card tests one idea: a short question and a short answer (one or two sentences).",
  "Prefer definitions, key mechanisms, formulas and comparisons the course stresses. No trick questions.",
  `Reply with a JSON array of up to ${DECK_SIZE} cards and nothing else:`,
  '[{"q": question, "a": answer, "source": the file name it came from, exactly as given}].',
  DOCUMENT_SAFETY,
].join(" ");

export function parseFlashcards(reply: string, fileNames: string[]): Flashcard[] {
  const start = reply.indexOf("[");
  const end = reply.lastIndexOf("]");
  if (start === -1 || end < start) throw new Error("Couldn't make flashcards this time. Try again.");
  let raw: unknown;
  try {
    raw = JSON.parse(reply.slice(start, end + 1));
  } catch {
    throw new Error("Couldn't make flashcards this time. Try again.");
  }
  const known = new Set(fileNames);
  const out: Flashcard[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const q = typeof r.q === "string" ? r.q.trim().slice(0, 400) : "";
    const a = typeof r.a === "string" ? r.a.trim().slice(0, 600) : "";
    if (!q || !a) continue;
    const card: Flashcard = { q, a };
    // Only keep a source that's a real file, so the app can open it.
    if (typeof r.source === "string" && known.has(r.source)) card.source = r.source;
    out.push(card);
  }
  if (out.length === 0) throw new Error("Couldn't make flashcards this time. Try again.");
  return out.slice(0, DECK_SIZE);
}

/** Makes a deck from the course files, focused on `topic` when given. */
export async function makeFlashcards(input: {
  courseName: string;
  docs: CourseDoc[];
  topic?: string | null;
  client?: MessagesClient;
  model?: string;
}): Promise<Flashcard[]> {
  const topic = input.topic?.trim() || null;
  const { picked } = pickCourseContext(input.docs, topic ?? "key ideas definitions summary", null, CONTEXT_CHARS);
  if (picked.length === 0) throw new Error("There's no readable text in this course's files yet. Add some PDFs, slides or notes.");
  const files = picked
    .map((d) => `<document name="${d.fileName}"${d.excerpt ? ' excerpt="true"' : ""}>\n${d.text}\n</document>`)
    .join("\n\n");
  const ask = topic ? `Make flashcards on this topic: ${topic}.` : "Make flashcards on the most important ideas in these files.";
  const client = input.client ?? makeClient();
  const response = await client.messages.create({
    model: modelName(input.model),
    max_tokens: 2048,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: `Course: ${input.courseName}\n\n${files}\n\n${ask}` }],
  });
  return parseFlashcards(replyText(response), picked.map((d) => d.fileName));
}
