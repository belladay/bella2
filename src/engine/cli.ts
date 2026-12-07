import "dotenv/config";
import path from "path";
import { listCourseFiles } from "./course";
import { isDocument } from "./extract";
import { getDocumentText } from "./cache";
import { askAboutCourse, CourseDoc } from "./courseAsk";

const USAGE = 'Usage: npm run ask -- <course-folder> "your question" [--file path/in/course.pdf]';

/**
 * Asks a question about a course folder from the terminal, the same way the
 * app's chat does: it searches every file, and --file points it at one.
 * The API key comes from .env.
 */
async function main() {
  const args = process.argv.slice(2);
  const fileFlag = args.indexOf("--file");
  let focusFile: string | null = null;
  if (fileFlag !== -1) {
    focusFile = args[fileFlag + 1] ?? null;
    args.splice(fileFlag, 2);
  }
  const [courseDir, ...questionParts] = args;
  const question = questionParts.join(" ").trim();
  if (!courseDir || !question) {
    console.error(USAGE);
    process.exit(1);
  }

  const { readable, unreadable } = await listCourseFiles(courseDir);
  const docs: CourseDoc[] = [];
  for (const fileName of readable.filter(isDocument)) {
    try {
      const { text, fromCache } = await getDocumentText(courseDir, fileName);
      console.log(`${fromCache ? "cached " : "read   "} ${fileName} (${text.length} characters)`);
      docs.push({ fileName, text });
    } catch (err) {
      console.log(`skipped ${fileName}: ${err instanceof Error ? err.message : err}`);
    }
  }
  if (docs.length === 0) throw new Error(`No readable files found in ${courseDir}`);
  console.log("\nAsking Claude...\n");
  const answer = await askAboutCourse({
    courseName: path.basename(path.resolve(courseDir)),
    docs,
    allFiles: [...readable, ...unreadable],
    question,
    focusFile,
  });
  console.log(answer);
}

main().catch((err) => {
  console.error(`Error: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
