import "dotenv/config";
import path from "path";
import { listPdfs, resolveMaterial } from "./course";
import { getDocumentText } from "./cache";
import { askAboutDocument } from "./ask";

const USAGE = 'Usage: npm run ask -- <course-folder> "your question" [--file name.pdf]';

async function main() {
  const args = process.argv.slice(2);
  const fileFlag = args.indexOf("--file");
  let fileName: string | undefined;
  if (fileFlag !== -1) {
    fileName = args[fileFlag + 1];
    args.splice(fileFlag, 2);
  }
  const [courseDir, ...questionParts] = args;
  const question = questionParts.join(" ").trim();
  if (!courseDir || !question) {
    console.error(USAGE);
    process.exit(1);
  }

  const pdfs = await listPdfs(courseDir);
  if (pdfs.length === 0) throw new Error(`No PDFs found in ${courseDir}`);
  if (!fileName) {
    if (pdfs.length > 1) {
      throw new Error(`This folder has ${pdfs.length} PDFs, pick one with --file:\n  ${pdfs.join("\n  ")}`);
    }
    fileName = pdfs[0];
  }

  const pdfPath = resolveMaterial(courseDir, fileName);
  console.log(`Reading ${path.basename(pdfPath)}...`);
  const { text, fromCache } = await getDocumentText(courseDir, fileName);
  console.log(`${fromCache ? "Loaded cached text" : "Extracted"} (${text.length} characters). Asking Claude...\n`);
  const answer = await askAboutDocument({ documentText: text, fileName, question });
  console.log(answer);
}

main().catch((err) => {
  console.error(`Error: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
