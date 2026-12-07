import { ContentBlock, DOCUMENT_SAFETY, imageBlock, ImageInput, makeClient, MessagesClient, modelName, replyText } from "./claude";

/**
 * Course-wide questions: every question searches all of a course's files.
 *
 * If the whole course fits in the budget, every file goes in whole. Otherwise
 * each file is split into chunks, the chunks are ranked by how well they match
 * the question (plus the last question, for follow-ups), and the best ones go in,
 * in their original order. The file the student has open is always included
 * first, whole if it fits. Answers cite the folder/file they came from.
 */

export interface CourseDoc {
  /** Path inside the course folder, e.g. "Lectures/Week 2.pptx". */
  fileName: string;
  text: string;
}

export interface ChatTurn {
  role: "user" | "bella";
  text: string;
}

/** Rough cap on course text per question (~100k tokens). */
export const COURSE_CONTEXT_CHARS = 400_000;
const CHUNK_CHARS = 2_000;
/** How many earlier messages go along for follow-up questions. */
export const HISTORY_TURNS = 6;

export interface PickedDoc {
  fileName: string;
  text: string;
  /** True when only the best-matching parts of the file are included. */
  excerpt: boolean;
}

const STOPWORDS = new Set(
  "the and for are but not you all any can her was one our out has have his how its may new now see two way who did get him let say she too use what when where which while with this that from they them then than there their will would should could about into your more some such only also just like does done what's how's i'm".split(
    " "
  )
);

export function terms(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9][a-z0-9'.-]*[a-z0-9]|[a-z0-9]/g) ?? []).filter(
    (w) => w.length >= 3 && !STOPWORDS.has(w)
  );
}

/** Splits text into ~CHUNK_CHARS pieces on paragraph (or slide) boundaries. */
export function chunkText(text: string, size = CHUNK_CHARS): string[] {
  const chunks: string[] = [];
  let current = "";
  for (const para of text.split(/\n\s*\n|(?=\[Slide \d+\])/)) {
    const p = para.trim();
    if (!p) continue;
    if (current && current.length + p.length + 2 > size) {
      chunks.push(current);
      current = "";
    }
    // A single huge paragraph gets cut into size-sized pieces.
    for (let i = 0; i < p.length; i += size) {
      const piece = p.slice(i, i + size);
      if (current && current.length + piece.length + 2 > size) {
        chunks.push(current);
        current = "";
      }
      current = current ? `${current}\n\n${piece}` : piece;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/** Chooses what course text goes with a question. */
export function pickCourseContext(
  docs: CourseDoc[],
  query: string,
  focusFile: string | null = null,
  budget = COURSE_CONTEXT_CHARS
): { picked: PickedDoc[]; excerpted: boolean } {
  const usable = docs.filter((d) => d.text.trim());
  const total = usable.reduce((n, d) => n + d.text.length, 0);
  const focusFirst = (a: CourseDoc, b: CourseDoc) => Number(b.fileName === focusFile) - Number(a.fileName === focusFile);
  if (total <= budget) {
    return { picked: [...usable].sort(focusFirst).map((d) => ({ ...d, excerpt: false })), excerpted: false };
  }

  // The open file goes in whole when it fits in half the budget.
  let left = budget;
  const whole = new Set<string>();
  const focus = usable.find((d) => d.fileName === focusFile);
  if (focus && focus.text.length <= budget / 2) {
    whole.add(focus.fileName);
    left -= focus.text.length;
  }

  // Rank every other chunk with a simple TF-IDF score against the question.
  const chunks = usable
    .filter((d) => !whole.has(d.fileName))
    .flatMap((d) => chunkText(d.text).map((text, index) => ({ fileName: d.fileName, index, text, words: terms(`${d.fileName} ${text}`) })));
  const df = new Map<string, number>();
  for (const c of chunks) for (const w of new Set(c.words)) df.set(w, (df.get(w) ?? 0) + 1);
  const q = [...new Set(terms(query))];
  const scored = chunks.map((c) => {
    const tf = new Map<string, number>();
    for (const w of c.words) tf.set(w, (tf.get(w) ?? 0) + 1);
    let score = 0;
    for (const w of q) {
      const n = tf.get(w);
      if (n) score += (1 + Math.log(n)) * Math.log(1 + chunks.length / (df.get(w) ?? 1));
    }
    if (c.fileName === focusFile) score *= 1.5;
    return { ...c, score };
  });
  scored.sort((a, b) => b.score - a.score);

  const chosen = new Map<string, { index: number; text: string }[]>();
  for (const c of scored) {
    if (c.score <= 0 || c.text.length > left) continue;
    left -= c.text.length;
    const list = chosen.get(c.fileName) ?? [];
    list.push({ index: c.index, text: c.text });
    chosen.set(c.fileName, list);
  }

  const picked: PickedDoc[] = [];
  if (focus && whole.has(focus.fileName)) picked.push({ ...focus, excerpt: false });
  for (const d of usable) {
    const parts = chosen.get(d.fileName);
    if (!parts) continue;
    parts.sort((a, b) => a.index - b.index);
    picked.push({ fileName: d.fileName, text: parts.map((p) => p.text).join("\n\n[…]\n\n"), excerpt: true });
  }
  return { picked, excerpted: true };
}

const SYSTEM_PROMPT = [
  "You are Bella, a study helper for a university student.",
  "You get the student's course files for one course and answer using ONLY what is in them.",
  "Cite where each part of your answer comes from by its folder/file path in parentheses, exactly as given in the document's name attribute,",
  'for example (Lectures/Week 2 notes.docx). Add the slide or page when the text shows one, e.g. (Lectures/Week 3.pptx, slide 4).',
  "If the files don't contain the answer, say so plainly instead of guessing, and say which files you checked if that helps.",
  "Some files may be excerpts (marked excerpt=\"true\"); if the answer might be in a part that wasn't included, say so.",
  "If the student has a file open, they are probably asking about it, but use any file that answers the question.",
  "Be clear and concise.",
  DOCUMENT_SAFETY,
].join(" ");

export function buildCourseMessage(input: {
  courseName: string;
  picked: PickedDoc[];
  question: string;
  focusFile: string | null;
  allFiles: string[];
}): string {
  const parts = [
    `Course: ${input.courseName}`,
    `Files in this course: ${input.allFiles.join(", ") || "none"}`,
    ...(input.focusFile ? [`The student has this file open: ${input.focusFile}`] : []),
  ];
  for (const d of input.picked) {
    parts.push(`<document name="${d.fileName}"${d.excerpt ? ' excerpt="true"' : ""}>\n${d.text}\n</document>`);
  }
  parts.push(`Question: ${input.question}`);
  return parts.join("\n\n");
}

export interface CourseAskInput {
  courseName: string;
  docs: CourseDoc[];
  /** Every file in the course (readable or not), so Claude knows what exists. */
  allFiles: string[];
  question: string;
  history?: ChatTurn[];
  focusFile?: string | null;
  /** When the open file is a screenshot, it's sent as a picture too. */
  image?: ImageInput;
  client?: MessagesClient;
  model?: string;
}

/** Asks a question about the whole course and returns Claude's answer. */
export async function askAboutCourse(input: CourseAskInput): Promise<string> {
  const focusFile = input.focusFile ?? null;
  const history = (input.history ?? []).slice(-HISTORY_TURNS);
  const lastQuestion = [...history].reverse().find((t) => t.role === "user")?.text ?? "";
  const { picked } = pickCourseContext(input.docs, `${input.question} ${lastQuestion}`, focusFile);
  if (picked.length === 0 && !input.image) {
    throw new Error("There's no readable text in this course's files yet. Add some PDFs, slides or notes.");
  }
  const text = buildCourseMessage({ courseName: input.courseName, picked, question: input.question, focusFile, allFiles: input.allFiles });
  const content: string | ContentBlock[] = input.image ? [imageBlock(input.image), { type: "text", text }] : text;

  // Earlier turns go first as plain messages so follow-ups make sense; only the
  // current question carries the course files.
  const messages: { role: "user" | "assistant"; content: string | ContentBlock[] }[] = [];
  for (const t of history) {
    const role = t.role === "bella" ? "assistant" : "user";
    const last = messages[messages.length - 1];
    if (last && last.role === role) last.content = `${last.content}\n\n${t.text}`;
    else messages.push({ role, content: t.text });
  }
  if (messages[0]?.role === "assistant") messages.shift();
  if (messages[messages.length - 1]?.role === "user") messages.pop(); // keep user/assistant alternating
  messages.push({ role: "user", content });

  const client = input.client ?? makeClient();
  const response = await client.messages.create({
    model: modelName(input.model),
    max_tokens: 2048,
    system: SYSTEM_PROMPT,
    messages,
  });
  return replyText(response);
}
