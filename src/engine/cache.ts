import fs from "fs/promises";
import path from "path";
import { extractPdfText } from "./pdf";
import { resolvePdf } from "./course";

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

export const CACHE_DIR_NAME = ".bella";

function cachePath(courseDir: string, fileName: string): string {
  return path.join(courseDir, CACHE_DIR_NAME, `${fileName}.json`);
}

export interface DocumentText {
  text: string;
  fromCache: boolean;
}

export async function getDocumentText(courseDir: string, fileName: string): Promise<DocumentText> {
  const pdfPath = resolvePdf(courseDir, fileName);
  const stat = await fs.stat(pdfPath);
  const file = cachePath(courseDir, fileName);

  try {
    const entry = JSON.parse(await fs.readFile(file, "utf8")) as CacheEntry;
    if (entry.size === stat.size && entry.mtimeMs === stat.mtimeMs) {
      return { text: entry.text, fromCache: true };
    }
  } catch {
    // No cache yet, or unreadable: extract below.
  }

  const text = await extractPdfText(pdfPath);
  const entry: CacheEntry = { size: stat.size, mtimeMs: stat.mtimeMs, text };
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(entry));
  return { text, fromCache: false };
}

/** Drops the cached text for a PDF that was deleted. */
export async function removeCachedText(courseDir: string, fileName: string): Promise<void> {
  await fs.rm(cachePath(courseDir, fileName), { force: true });
}
