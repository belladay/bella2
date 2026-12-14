import crypto from "crypto";
import { courseData } from "./store";
import { DOCUMENT_SAFETY, makeClient, MessagesClient, modelName, replyText } from "./claude";
import { readSyllabus } from "./courseDocs";

/**
 * A course's overview: its colour, a short description, and contacts (profs,
 * TAs...). Saved under the "details" key. Bella fills the description and
 * contacts from the syllabus; anything the student adds or edits is kept.
 */
export interface Contact {
  id: string;
  name: string;
  /** e.g. "Instructor", "TA", "Lab instructor". */
  role?: string;
  email?: string;
  phone?: string;
  office?: string;
  officeHours?: string;
  /** True when Bella read this from the syllabus (and may replace it on a refresh). */
  fromSyllabus?: boolean;
}

export interface CourseDetails {
  /** Hex colour like "#5a9479"; unset means the app picks one. */
  color?: string;
  description?: string;
  descriptionFromSyllabus?: boolean;
  contacts: Contact[];
  /** The syllabus file the details were last filled from. */
  filledFrom?: string;
}

export type DetailsPatch = { color?: string | null; description?: string };
export type NewContact = Omit<Contact, "id" | "fromSyllabus">;
export type ContactPatch = Partial<NewContact>;

const KEY = "details";
const COLOR_RE = /^#[0-9a-f]{6}$/i;
const CONTACT_FIELDS = ["name", "role", "email", "phone", "office", "officeHours"] as const;

const withDefaults = (d: Partial<CourseDetails>): CourseDetails => ({ ...d, contacts: d.contacts ?? [] });

export async function getCourseDetails(courseDir: string): Promise<CourseDetails> {
  return withDefaults(await courseData(courseDir).read<Partial<CourseDetails>>(KEY, {}));
}

async function change(courseDir: string, fn: (d: CourseDetails) => void): Promise<CourseDetails> {
  return withDefaults(
    await courseData(courseDir).update<Partial<CourseDetails>>(KEY, {}, (data) => {
      const d = withDefaults(data);
      fn(d);
      return d;
    })
  );
}

export async function updateCourseDetails(courseDir: string, patch: DetailsPatch): Promise<CourseDetails> {
  if (patch.color && !COLOR_RE.test(patch.color)) throw new Error("Colour must look like #5a9479");
  return change(courseDir, (d) => {
    if (patch.color === null) delete d.color;
    else if (patch.color) d.color = patch.color.toLowerCase();
    if (patch.description !== undefined) {
      const text = patch.description.trim().slice(0, 2000);
      if (text) d.description = text;
      else delete d.description;
      delete d.descriptionFromSyllabus; // the student wrote it, so a refresh leaves it alone
    }
  });
}

/** Trims fields, drops empty ones, and caps lengths. */
function cleanContact<T extends Partial<NewContact>>(c: T): T {
  const out = { ...c };
  for (const f of CONTACT_FIELDS) {
    const v = out[f];
    if (v === undefined) continue;
    const t = String(v).trim().slice(0, 300);
    if (t) out[f] = t as never;
    else delete out[f];
  }
  return out;
}

export async function addContact(courseDir: string, input: NewContact): Promise<Contact> {
  const c = cleanContact(input);
  if (!c.name) throw new Error("Give the contact a name");
  const contact: Contact = { ...c, id: crypto.randomUUID() };
  await change(courseDir, (d) => {
    d.contacts.push(contact);
  });
  return contact;
}

export async function updateContact(courseDir: string, id: string, patch: ContactPatch): Promise<Contact> {
  let updated: Contact | undefined;
  await change(courseDir, (d) => {
    const contact = d.contacts.find((c) => c.id === id);
    if (!contact) throw new Error("That contact no longer exists");
    for (const f of CONTACT_FIELDS) {
      if (patch[f] === undefined) continue;
      const v = String(patch[f]).trim().slice(0, 300);
      if (f === "name" && !v) throw new Error("A contact needs a name");
      if (v) contact[f] = v;
      else if (f !== "name") delete contact[f];
    }
    delete contact.fromSyllabus; // edited by hand, so keep it on a refresh
    updated = contact;
  });
  return updated!;
}

export async function deleteContact(courseDir: string, id: string): Promise<void> {
  await change(courseDir, (d) => {
    d.contacts = d.contacts.filter((c) => c.id !== id);
  });
}

// ---------- filling from the syllabus ----------

export interface SyllabusDetails {
  description?: string;
  contacts: NewContact[];
}

const SYSTEM_PROMPT = [
  "You read a university course syllabus and pull out the course overview and contacts.",
  "Use ONLY what the syllabus says. Do not guess emails, offices or hours.",
  "Reply with a JSON object and nothing else:",
  '{"description": one or two plain sentences on what the course covers (omit if the syllabus doesn\'t say),',
  '"contacts": [{"name", "role" (e.g. Instructor, TA), "email", "phone", "office", "officeHours" (as written, e.g. "Tue 2-4pm, EN-3029")}]}.',
  "Include every instructor, TA or other contact person listed, with only the fields the syllabus gives.",
  DOCUMENT_SAFETY,
].join(" ");

export function parseSyllabusDetails(reply: string): SyllabusDetails {
  const start = reply.indexOf("{");
  const end = reply.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("Couldn't read the course details from the syllabus. Try again.");
  let raw: unknown;
  try {
    raw = JSON.parse(reply.slice(start, end + 1));
  } catch {
    throw new Error("Couldn't read the course details from the syllabus. Try again.");
  }
  const r = (raw ?? {}) as Record<string, unknown>;
  const contacts: NewContact[] = [];
  for (const item of Array.isArray(r.contacts) ? r.contacts : []) {
    if (!item || typeof item !== "object") continue;
    const src = item as Record<string, unknown>;
    const c: Partial<NewContact> = {};
    for (const f of CONTACT_FIELDS) if (typeof src[f] === "string") c[f] = src[f] as string;
    const cleaned = cleanContact(c);
    if (cleaned.name) contacts.push(cleaned as NewContact);
  }
  const description = typeof r.description === "string" ? r.description.trim().slice(0, 2000) : "";
  return { ...(description ? { description } : {}), contacts: contacts.slice(0, 20) };
}

/** Asks Claude to pull the description and contacts out of the syllabus text. */
export async function readSyllabusDetails(input: {
  syllabusName: string;
  text: string;
  client?: MessagesClient;
  model?: string;
}): Promise<SyllabusDetails> {
  const client = input.client ?? makeClient();
  const response = await client.messages.create({
    model: modelName(input.model),
    max_tokens: 2048,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: `<document name="${input.syllabusName}">\n${input.text.slice(0, 200_000)}\n</document>` }],
  });
  return parseSyllabusDetails(replyText(response));
}

/**
 * Saves what was read from the syllabus: replaces contacts that came from a
 * syllabus before, keeps ones the student added or edited (and skips syllabus
 * contacts with the same name as one of those), and only sets the description
 * if the student hasn't written their own.
 */
export function applySyllabusDetails(courseDir: string, syllabus: string, found: SyllabusDetails): Promise<CourseDetails> {
  return change(courseDir, (d) => {
    const kept = d.contacts.filter((c) => !c.fromSyllabus);
    const keptNames = new Set(kept.map((c) => c.name.toLowerCase()));
    const fresh = found.contacts
      .filter((c) => !keptNames.has(c.name.toLowerCase()))
      .map((c): Contact => ({ ...c, id: crypto.randomUUID(), fromSyllabus: true }));
    d.contacts = [...fresh, ...kept];
    if (found.description && (!d.description || d.descriptionFromSyllabus)) {
      d.description = found.description;
      d.descriptionFromSyllabus = true;
    }
    d.filledFrom = syllabus;
  });
}

/** Reads the course's syllabus with Claude and saves the description and contacts found in it. */
export async function fillDetailsFromSyllabus(courseDir: string, client?: MessagesClient): Promise<CourseDetails> {
  const { syllabus, text } = await readSyllabus(courseDir);
  const found = await readSyllabusDetails({ syllabusName: syllabus, text, client });
  return applySyllabusDetails(courseDir, syllabus, found);
}
