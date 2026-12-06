import fs from "fs/promises";
import { extractPdfText } from "./pdf";
import { resolveMaterial } from "./course";
import { DATA_DIR_NAME, dataPath, readJson, writeJson } from "./store";

/**
 * Extracted text is saved in a hidden .bella folder inside each course folder,
 * one JSON file per PDF. A cache entry is reused only while the PDF's size and
 * modified time still match, so replacing a PDF triggers a fresh extraction.
 */
interface CacheEntry {
  size: number;
  mtimeMs: number;
  text: string;
}

/** Kept for older imports; same as DATA_DIR_NAME in store.ts. */
export const CACHE_DIR_NAME = DATA_DIR_NAME;

function cachePath(courseDir: string, fileName: string): string {
  return dataPath(courseDir, `${fileName}.json`);
}

export interface DocumentText {
  text: string;
  fromCache: boolean;
}

export async function getDocumentText(courseDir: string, fileName: string): Promise<DocumentText> {
  const pdfPath = resolveMaterial(courseDir, fileName);
  const stat = await fs.stat(pdfPath);
  const file = cachePath(courseDir, fileName);

  const cached = await readJson<CacheEntry | null>(file, null);
  if (cached && cached.size === stat.size && cached.mtimeMs === stat.mtimeMs) {
    return { text: cached.text, fromCache: true };
  }

  const text = await extractPdfText(pdfPath);
  const entry: CacheEntry = { size: stat.size, mtimeMs: stat.mtimeMs, text };
  // Extracted text can be big, so it's saved without indentation.
  await writeJson(file, entry, { pretty: false });
  return { text, fromCache: false };
}

/** Drops the cached text for a PDF that was deleted. */
export async function removeCachedText(courseDir: string, fileName: string): Promise<void> {
  await fs.rm(cachePath(courseDir, fileName), { force: true });
}
