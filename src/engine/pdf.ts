import fs from "fs/promises";
import { PDFParse } from "pdf-parse";

/** Pulls all the text out of one PDF file. */
export async function extractPdfText(pdfPath: string): Promise<string> {
  const data = await fs.readFile(pdfPath);
  const parser = new PDFParse({ data: new Uint8Array(data) });
  try {
    const result = await parser.getText();
    return result.text.trim();
  } finally {
    await parser.destroy();
  }
}
