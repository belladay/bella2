import { ipcMain } from "electron";
import fs from "fs/promises";
import { IPC } from "../../shared/types";
import { courseDir } from "../config";
import { failure } from "./context";
import { listDocuments, resolveMaterial, safeRelPath } from "../../engine/course";
import { getDocumentText } from "../../engine/cache";
import { isStale, loadSummary, summarizeFolder, SummaryDoc } from "../../engine/folderSummary";

/** Every readable file in a folder (and its subfolders), with its text and a size/time stamp. */
async function folderDocs(dir: string, folder: string): Promise<SummaryDoc[]> {
  const docs: SummaryDoc[] = [];
  for (const fileName of (await listDocuments(dir)).filter((f) => f.startsWith(`${folder}/`))) {
    const stat = await fs.stat(resolveMaterial(dir, fileName)).catch(() => null);
    const doc = await getDocumentText(dir, fileName).catch(() => null);
    if (stat && doc) docs.push({ fileName, text: doc.text, stamp: `${stat.size}-${Math.round(stat.mtimeMs)}` });
  }
  return docs;
}

/** "Open summary" on a folder: the saved summary if there is one, otherwise (or on refresh) a new one. */
export function registerSummaryIpc() {
  ipcMain.handle(IPC.folderSummary, async (_e, course: string, rawFolder: string, refresh: boolean) => {
    try {
      const dir = courseDir(course);
      const folder = safeRelPath(rawFolder);
      const docs = await folderDocs(dir, folder);
      const saved = refresh ? null : await loadSummary(dir, folder);
      if (saved) return { ok: true, ...saved, stale: isStale(saved, docs), fileCount: docs.length };
      const fresh = await summarizeFolder({ courseDir: dir, courseName: course, folder, docs });
      return { ok: true, ...fresh, stale: false, fileCount: docs.length };
    } catch (err) {
      return failure(err);
    }
  });
}
