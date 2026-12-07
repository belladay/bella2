import fs from "fs/promises";
import { extractText } from "./extract";
import { InjectionWarning, scanForInjection } from "./injection";
import { resolveMaterial, safeRelPath } from "./course";
import { courseData } from "./store";

/**
 * Extracted text is saved in a hidden .bella folder inside each course folder,
 * one JSON file per document. A cache entry is reused only while the file's size
 * and modified time still match, so replacing a file triggers a fresh extraction.
 *
 * Each fresh extraction is also scanned for prompt injection, and the result
 * (or a read error) goes into .bella/flags.json so the Files list can show it
 * without opening every cache file.
 */
interface CacheEntry {
  size: number;
  mtimeMs: number;
  text: string;
  warnings?: InjectionWarning[];
}

/** What the Files list shows next to a file. */
export interface FileFlag {
  warnings?: InjectionWarning[];
  /** Set when the file couldn't be read (damaged, password-protected...). */
  error?: string;
}

/**
 * Data key for a file's cached text. Files directly in the course folder use the
 * file name (stored as .bella/<file>.json, as before); files in subfolders go
 * under text/ so a course subfolder can never collide with keys like "chats".
 */
function textKey(fileName: string): string {
  const rel = safeRelPath(fileName);
  return rel.includes("/") ? `text/${rel}` : rel;
}

const FLAGS = "flags";

export function loadFlags(courseDir: string): Promise<Record<string, FileFlag>> {
  return courseData(courseDir).read<Record<string, FileFlag>>(FLAGS, {});
}

/** Sets or clears a file's flag. Several files can finish at once; the store runs these one at a time. */
async function setFlag(courseDir: string, fileName: string, flag: FileFlag | null): Promise<void> {
  const rel = safeRelPath(fileName);
  const flags = await loadFlags(courseDir);
  const has = rel in flags;
  if (!has && !(flag && (flag.error || flag.warnings?.length))) return; // nothing to change
  await courseData(courseDir).update<Record<string, FileFlag>>(FLAGS, {}, (all) => {
    if (flag && (flag.error || flag.warnings?.length)) all[rel] = flag;
    else delete all[rel];
  });
}

export interface DocumentText {
  text: string;
  fromCache: boolean;
  warnings: InjectionWarning[];
}

export async function getDocumentText(courseDir: string, fileName: string): Promise<DocumentText> {
  const filePath = resolveMaterial(courseDir, fileName);
  const stat = await fs.stat(filePath);
  const data = courseData(courseDir);
  const key = textKey(fileName);
  const cached = await data.read<CacheEntry | null>(key, null);
  if (cached && cached.size === stat.size && cached.mtimeMs === stat.mtimeMs) {
    return { text: cached.text, fromCache: true, warnings: cached.warnings ?? [] };
  }

  let text: string;
  try {
    text = await extractText(filePath);
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    await setFlag(courseDir, fileName, { error }).catch(() => {});
    throw new Error(`Couldn't read ${fileName}: ${error}`);
  }
  const warnings = scanForInjection(text);
  const entry: CacheEntry = { size: stat.size, mtimeMs: stat.mtimeMs, text, ...(warnings.length ? { warnings } : {}) };
  // Extracted text can be big, so it's saved without indentation.
  await data.write(key, entry, { compact: true });
  await setFlag(courseDir, fileName, warnings.length ? { warnings } : null);
  return { text, fromCache: false, warnings };
}

/** Drops the cached text and any flag for a file that was deleted. */
export async function removeCachedText(courseDir: string, fileName: string): Promise<void> {
  await courseData(courseDir).remove(textKey(fileName));
  await setFlag(courseDir, fileName, null);
}
