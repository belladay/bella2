import "dotenv/config";
import path from "path";
import { askAboutCourse } from "./courseAsk";
import { loadCourseDocs } from "./courseDocs";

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

  const { docs, readable, unreadable } = await loadCourseDocs(courseDir, (fileName, r) =>
    console.log("error" in r ? `skipped ${fileName}: ${r.error}` : `${r.fromCache ? "cached " : "read   "} ${fileName} (${r.chars} characters)`)
  );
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
