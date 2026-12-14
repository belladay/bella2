import crypto from "crypto";
import { courseData } from "./store";
import { DOCUMENT_SAFETY, makeClient, MessagesClient, modelName, replyText } from "./claude";
import { readSyllabus } from "./courseDocs";

/**
 * A course's topic map: the week-by-week topics from the syllabus, and which
 * ones you've studied. Saved under the "topics" key.
 *
 * A topic counts as studied when you tick it, or (if you haven't said either
 * way) when you've asked Bella about it in the course chat.
 */
export interface Topic {
  id: string;
  /** e.g. "Week 3" or "Unit 2". */
  label: string;
  title: string;
  /** Set when a chat question matched this topic. */
  asked?: boolean;
  /** Your own tick or untick; wins over `asked`. */
  manual?: boolean;
}

export interface CourseTopics {
  topics: Topic[];
  /** The syllabus the topics were last read from. */
  filledFrom?: string;
}

const KEY = "topics";
const MAX_TOPICS = 30;

export const isStudied = (t: Topic) => t.manual ?? t.asked ?? false;

const withDefaults = (d: Partial<CourseTopics>): CourseTopics => ({ ...d, topics: d.topics ?? [] });

export async function getTopics(courseDir: string): Promise<CourseTopics> {
  return withDefaults(await courseData(courseDir).read<Partial<CourseTopics>>(KEY, {}));
}

function change(courseDir: string, fn: (d: CourseTopics) => void): Promise<CourseTopics> {
  return courseData(courseDir)
    .update<Partial<CourseTopics>>(KEY, {}, (data) => {
      const d = withDefaults(data);
      fn(d);
      return d;
    })
    .then(withDefaults);
}

/** Tick (true), untick (false), or go back to automatic (null). */
export function setTopicStudied(courseDir: string, id: string, studied: boolean | null): Promise<CourseTopics> {
  return change(courseDir, (d) => {
    const t = d.topics.find((x) => x.id === id);
    if (!t) throw new Error("That topic no longer exists");
    if (studied === null) delete t.manual;
    else t.manual = studied;
  });
}

// ---------- matching chat questions to topics ----------

/** Words too common in topic names to say what a question is about. */
const STOP = new Set(
  "about above after again against basic basics chapter chapters course during exam exams final from introduction intro into lecture lectures midterm more other overview part parts review section system systems their there these thing things through topic topics unit units week weeks what when where which with your".split(
    " "
  )
);

/** The words that identify a topic, cut to 4 letters so "muscles" matches "muscular". */
function keyWords(text: string): string[] {
  return (text.toLowerCase().match(/[a-z][a-z0-9-]{3,}/g) ?? []).filter((w) => !STOP.has(w)).map((w) => w.slice(0, 4));
}

/** Topics whose key words appear in the question. */
export function topicsInQuestion(topics: Topic[], question: string): Topic[] {
  const asked = new Set(keyWords(question));
  return topics.filter((t) => keyWords(t.title).some((w) => asked.has(w)));
}

/** Marks topics the question is about as asked. Returns how many became studied (not unticked by hand). */
export async function markTopicsFromQuestion(courseDir: string, question: string): Promise<number> {
  const current = await getTopics(courseDir);
  const hits = topicsInQuestion(current.topics, question).filter((t) => !t.asked);
  if (hits.length === 0) return 0;
  const ids = new Set(hits.map((t) => t.id));
  await change(courseDir, (d) => {
    for (const t of d.topics) if (ids.has(t.id)) t.asked = true;
  });
  return hits.filter((t) => t.manual === undefined).length;
}

// ---------- reading topics from the syllabus ----------

export interface FoundTopic {
  label: string;
  title: string;
}

const SYSTEM_PROMPT = [
  "You read a university course syllabus and list its schedule of topics in order.",
  "Use ONLY what the syllabus says. If it has a week-by-week (or lecture or unit) schedule, use that.",
  "Leave out exams, holidays and reading weeks.",
  "Reply with a JSON array and nothing else:",
  '[{"label": short label like "Week 1" or "Unit 2", "title": the topic in a few words, e.g. "Cells and organelles"}].',
  `At most ${MAX_TOPICS} items. If the syllabus has no schedule of topics, reply [].`,
  DOCUMENT_SAFETY,
].join(" ");

export function parseSyllabusTopics(reply: string): FoundTopic[] {
  const start = reply.indexOf("[");
  const end = reply.lastIndexOf("]");
  if (start === -1 || end < start) throw new Error("Couldn't read the topics from the syllabus. Try again.");
  let raw: unknown;
  try {
    raw = JSON.parse(reply.slice(start, end + 1));
  } catch {
    throw new Error("Couldn't read the topics from the syllabus. Try again.");
  }
  const out: FoundTopic[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const title = typeof r.title === "string" ? r.title.trim().slice(0, 120) : "";
    if (!title) continue;
    const label = typeof r.label === "string" && r.label.trim() ? r.label.trim().slice(0, 30) : `Topic ${out.length + 1}`;
    out.push({ label, title });
  }
  return out.slice(0, MAX_TOPICS);
}

/** Asks Claude for the schedule of topics in the syllabus. */
export async function readSyllabusTopics(input: {
  syllabusName: string;
  text: string;
  client?: MessagesClient;
  model?: string;
}): Promise<FoundTopic[]> {
  const client = input.client ?? makeClient();
  const response = await client.messages.create({
    model: modelName(input.model),
    max_tokens: 2048,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: `<document name="${input.syllabusName}">\n${input.text.slice(0, 200_000)}\n</document>` }],
  });
  return parseSyllabusTopics(replyText(response));
}

/** Saves topics read from the syllabus, keeping ticks and chat marks for topics with the same title. */
export function applySyllabusTopics(courseDir: string, syllabus: string, found: FoundTopic[]): Promise<CourseTopics> {
  return change(courseDir, (d) => {
    const old = new Map(d.topics.map((t) => [t.title.toLowerCase(), t]));
    d.topics = found.map((f) => {
      const prev = old.get(f.title.toLowerCase());
      const t: Topic = { id: prev?.id ?? crypto.randomUUID(), label: f.label, title: f.title };
      if (prev?.asked) t.asked = true;
      if (prev?.manual !== undefined) t.manual = prev.manual;
      return t;
    });
    d.filledFrom = syllabus;
  });
}

/** Reads the course's syllabus with Claude and saves its schedule of topics. */
export async function fillTopicsFromSyllabus(courseDir: string, client?: MessagesClient): Promise<CourseTopics> {
  const { syllabus, text } = await readSyllabus(courseDir);
  const found = await readSyllabusTopics({ syllabusName: syllabus, text, client });
  return applySyllabusTopics(courseDir, syllabus, found);
}
