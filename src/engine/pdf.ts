import fs from "fs/promises";

/**
 * Pulls all the text out of one PDF file. pdf-parse is loaded on first use, so
 * code that only needs to know file types (course.ts, extract.ts) doesn't pay
 * for loading it.
 */
export async function extractPdfText(pdfPath: string): Promise<string> {
  const { PDFParse } = await import("pdf-parse");
  const data = await fs.readFile(pdfPath);
  const parser = new PDFParse({ data: new Uint8Array(data) });
  try {
    const result = await parser.getText();
    return result.text.trim();
  } finally {
    await parser.destroy();
  }
}
