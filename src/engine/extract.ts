import fs from "fs/promises";
import path from "path";
import { extractPdfText } from "./pdf";
import { readZip } from "./zip";

/**
 * Turns a course file into plain text for Claude, by file type.
 *
 * - PDF: pdf-parse
 * - Plain text, Markdown, CSV, code, LaTeX, JSON, XML...: read as-is
 * - HTML: tags removed (hidden text is kept on purpose, so the injection scan sees it)
 * - RTF: control words removed
 * - Jupyter notebooks: the cells' text
 * - Word, PowerPoint (with speaker notes), Excel, OpenDocument, EPUB: the XML inside the zip
 *
 * Images aren't here: they go to Claude as pictures (see ask.ts).
 */

const PLAIN_TEXT = new Set([
  ".txt", ".md", ".markdown", ".rst", ".csv", ".tsv", ".json", ".xml", ".yaml", ".yml", ".tex", ".bib", ".log",
  // code
  ".py", ".js", ".ts", ".tsx", ".jsx", ".java", ".c", ".h", ".cpp", ".hpp", ".cc", ".cs", ".go", ".rs", ".rb", ".php",
  ".swift", ".kt", ".m", ".r", ".jl", ".sql", ".sh", ".asm", ".s", ".v", ".sv", ".vhd", ".vhdl", ".css", ".scss",
]);
const HTML = new Set([".html", ".htm", ".xhtml"]);
const ZIPPED = new Set([".docx", ".pptx", ".xlsx", ".odt", ".odp", ".ods", ".epub"]);
const OTHER = new Set([".pdf", ".rtf", ".ipynb"]);

/** Every extension Bella can read, without dots (images included), e.g. for a file picker. */
export function readableExtensions(): string[] {
  return [...PLAIN_TEXT, ...HTML, ...ZIPPED, ...OTHER, ".png", ".jpg", ".jpeg", ".gif", ".webp"].map((e) => e.slice(1));
}

/** Text files bigger than this are cut off (very long text won't fit in one request anyway). */
const MAX_TEXT_BYTES = 5 * 1024 * 1024;

/** True when Bella can pull text out of this file. */
export function isDocument(name: string): boolean {
  const ext = path.extname(name).toLowerCase();
  return PLAIN_TEXT.has(ext) || HTML.has(ext) || ZIPPED.has(ext) || OTHER.has(ext);
}

/** A short label for the file type, shown as a tag in the Files list (PDFs get none). */
export function documentLabel(name: string): string | undefined {
  const ext = path.extname(name).toLowerCase();
  const labels: Record<string, string> = {
    ".docx": "Word", ".pptx": "Slides", ".xlsx": "Excel", ".odt": "Doc", ".odp": "Slides", ".ods": "Sheet",
    ".epub": "Book", ".ipynb": "Notebook", ".html": "HTML", ".htm": "HTML", ".xhtml": "HTML", ".md": "Markdown",
    ".txt": "Text", ".rtf": "Text", ".csv": "CSV", ".tex": "LaTeX",
  };
  if (ext === ".pdf") return undefined;
  return labels[ext] ?? (PLAIN_TEXT.has(ext) ? ext.slice(1).toUpperCase() : undefined);
}

export async function extractText(file: string): Promise<string> {
  const ext = path.extname(file).toLowerCase();
  if (ext === ".pdf") return extractPdfText(file);
  const buf = await fs.readFile(file);
  if (PLAIN_TEXT.has(ext)) return tidy(decodeText(buf));
  if (HTML.has(ext)) return htmlToText(decodeText(buf));
  if (ext === ".rtf") return rtfToText(buf.toString("latin1"));
  if (ext === ".ipynb") return notebookToText(decodeText(buf));
  if (ext === ".docx") return docxToText(buf);
  if (ext === ".pptx") return pptxToText(buf);
  if (ext === ".xlsx") return xlsxToText(buf);
  if (ext === ".odt" || ext === ".odp" || ext === ".ods") return odfToText(buf);
  if (ext === ".epub") return epubToText(buf);
  throw new Error(`Bella can't read ${ext || "this kind of"} files yet.`);
}

// ---------- helpers ----------

function decodeText(buf: Buffer): string {
  return buf.subarray(0, MAX_TEXT_BYTES).toString("utf8").replace(/^﻿/, "");
}

/** Trims lines and squeezes runs of blank lines. */
function tidy(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function decodeEntities(s: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return named[code.toLowerCase()] ?? m;
  });
}

/** Removes markup, turning the given closing/self-closing tags into line breaks or tabs. */
function xmlToText(xml: string, breaks: RegExp, tabs?: RegExp): string {
  let s = xml.replace(breaks, "\n");
  if (tabs) s = s.replace(tabs, "\t");
  return tidy(decodeEntities(s.replace(/<[^>]+>/g, "")));
}

export function htmlToText(html: string): string {
  const body = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|noscript|svg)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<\s*br\s*\/?>/gi, "\n");
  return xmlToText(body, /<\/(p|div|li|h[1-6]|tr|section|article|header|footer|blockquote|pre|table|ul|ol)>/gi, /<\/t[dh]>/gi)
    .replace(/[ \t]{2,}/g, " ");
}

export function rtfToText(rtf: string): string {
  return tidy(
    rtf
      .replace(/\\'([0-9a-f]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
      .replace(/\\(par|line)\b ?/g, "\n")
      .replace(/\\tab\b ?/g, "\t")
      .replace(/\{\\\*[^{}]*\}/g, "")
      .replace(/\\[a-z]+-?\d* ?/gi, "")
      .replace(/[{}]/g, "")
  );
}

function notebookToText(json: string): string {
  const nb = JSON.parse(json) as { cells?: { cell_type?: string; source?: string | string[] }[] };
  return tidy(
    (nb.cells ?? [])
      .map((c) => {
        const src = Array.isArray(c.source) ? c.source.join("") : c.source ?? "";
        return c.cell_type === "code" ? `[code]\n${src}` : src;
      })
      .join("\n\n")
  );
}

/** Zip entries like ppt/slides/slide10.xml, sorted by their number (slide2 before slide10). */
function numbered(entries: Map<string, Buffer>, re: RegExp): [number, string][] {
  return [...entries.entries()]
    .map(([name, data]): [number, string] | null => {
      const m = re.exec(name);
      return m ? [Number(m[1]), data.toString("utf8")] : null;
    })
    .filter((x): x is [number, string] => !!x)
    .sort((a, b) => a[0] - b[0]);
}

function docxToText(buf: Buffer): string {
  const xml = readZip(buf, (n) => n === "word/document.xml").get("word/document.xml");
  if (!xml) throw new Error("This Word file has no document inside.");
  return xmlToText(xml.toString("utf8").replace(/<w:tab\/>/g, "\t").replace(/<w:br\/>/g, "\n"), /<\/w:p>/g, /<\/w:tc>/g);
}

function pptxToText(buf: Buffer): string {
  const entries = readZip(buf, (n) => /^ppt\/(slides\/slide|notesSlides\/notesSlide)\d+\.xml$/.test(n));
  const notes = new Map(numbered(entries, /^ppt\/notesSlides\/notesSlide(\d+)\.xml$/));
  return numbered(entries, /^ppt\/slides\/slide(\d+)\.xml$/)
    .map(([n, xml]) => {
      const slide = xmlToText(xml, /<\/a:p>/g);
      const note = notes.has(n) ? xmlToText(notes.get(n)!, /<\/a:p>/g).replace(/^\d+$/m, "").trim() : "";
      return `[Slide ${n}]\n${slide}${note ? `\n[Speaker notes]\n${note}` : ""}`;
    })
    .join("\n\n");
}

function xlsxToText(buf: Buffer): string {
  const entries = readZip(buf, (n) => n === "xl/sharedStrings.xml" || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const shared = [...(entries.get("xl/sharedStrings.xml")?.toString("utf8") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map(
    (m) => decodeEntities(m[1].replace(/<[^>]+>/g, ""))
  );
  return numbered(entries, /^xl\/worksheets\/sheet(\d+)\.xml$/)
    .map(([n, xml]) => {
      const rows = [...xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((row) =>
        [...row[1].matchAll(/<c([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)]
          .map(([, attrs, inner = ""]) => {
            const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
            if (/t="s"/.test(attrs) && v !== undefined) return shared[Number(v)] ?? "";
            if (/t="inlineStr"/.test(attrs)) return decodeEntities(inner.replace(/<[^>]+>/g, ""));
            return v !== undefined ? decodeEntities(v) : "";
          })
          .join("\t")
          .replace(/\t+$/, "")
      );
      return `[Sheet ${n}]\n${rows.filter((r) => r.trim()).join("\n")}`;
    })
    .join("\n\n");
}

function odfToText(buf: Buffer): string {
  const xml = readZip(buf, (n) => n === "content.xml").get("content.xml");
  if (!xml) throw new Error("This file has no content inside.");
  return xmlToText(
    xml.toString("utf8").replace(/<text:tab\/>/g, "\t").replace(/<text:line-break\/>/g, "\n"),
    /<\/(text:p|text:h|table:table-row|draw:page)>/g,
    /<\/table:table-cell>/g
  );
}

function epubToText(buf: Buffer): string {
  const entries = readZip(buf, (n) => /\.(x?html?)$/i.test(n));
  return [...entries.entries()]
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([, data]) => htmlToText(data.toString("utf8")))
    .filter((t) => t)
    .join("\n\n");
}
