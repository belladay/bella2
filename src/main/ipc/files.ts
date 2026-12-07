import { clipboard, dialog, ipcMain, shell } from "electron";
import fs from "fs/promises";
import path from "path";
import { CourseFile, IPC } from "../../shared/types";
import { courseDir } from "../config";
import { imagePreviewDataUrl, toPng } from "../images";
import { IpcContext } from "./context";
import { importFiles, isImage, listCourseFiles, resolveMaterial } from "../../engine/course";
import { documentLabel, readableExtensions } from "../../engine/extract";
import { getDocumentText, loadFlags } from "../../engine/cache";
import { saveScreenshot } from "../../engine/screenshots";
import { undoLastOrganize } from "../../engine/organize";
import { afterMoves } from "../organizer";

/**
 * Reads (and scans) a course's documents in the background so their text is ready
 * and any warnings show up in the Files list without asking about each file first.
 * Tells the window to refresh if anything new was found. One run per course at a time.
 */
const warming = new Set<string>();
async function warmUp(course: string, dir: string, docs: string[], ctx: IpcContext) {
  if (warming.has(dir)) return;
  warming.add(dir);
  let changed = false;
  try {
    for (const name of docs) {
      try {
        if (!(await getDocumentText(dir, name)).fromCache) changed = true;
      } catch {
        changed = true; // now flagged as unreadable; it's skipped next time
      }
    }
  } finally {
    warming.delete(dir);
  }
  if (changed) ctx.getWindow()?.webContents.send(IPC.libraryChanged, course);
}

/** Course files: listing, adding files, opening, trashing, previews and pasted screenshots. */
export function registerFileIpc(ctx: IpcContext) {
  ipcMain.handle(IPC.listFiles, async (_e, course: string): Promise<CourseFile[]> => {
    const dir = courseDir(course);
    const [{ readable, unreadable }, flags] = await Promise.all([listCourseFiles(dir), loadFlags(dir)]);
    const size = async (name: string) => (await fs.stat(path.join(dir, name)).catch(() => null))?.size ?? 0;
    const files = await Promise.all([
      ...readable.map(async (name): Promise<CourseFile> => {
        const flag = flags[name];
        const label = documentLabel(name);
        return {
          name,
          sizeBytes: await size(name),
          kind: isImage(name) ? "image" : name.toLowerCase().endsWith(".pdf") ? "pdf" : "doc",
          ...(label ? { label } : {}),
          ...(flag?.warnings?.length ? { warnings: flag.warnings.map((w) => w.line) } : {}),
          ...(flag?.error ? { error: flag.error } : {}),
        };
      }),
      ...unreadable.map(async (name): Promise<CourseFile> => ({ name, sizeBytes: await size(name), kind: "unreadable" })),
    ]);
    const folder = (n: string) => (n.includes("/") ? n.slice(0, n.lastIndexOf("/")) : "");
    files.sort((a, b) => folder(a.name).localeCompare(folder(b.name)) || a.name.localeCompare(b.name));
    void warmUp(course, dir, readable.filter((n) => !isImage(n) && !flags[n]?.error), ctx);
    return files;
  });

  ipcMain.handle(IPC.pickFiles, async (_e, course: string) => {
    const dir = courseDir(course);
    const opts: Electron.OpenDialogOptions = {
      title: `Add files to ${course}`,
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "Course files", extensions: readableExtensions() }],
    };
    const win = ctx.getWindow();
    const picked = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    if (picked.canceled) return [];
    return importFiles(dir, picked.filePaths);
  });

  ipcMain.handle(IPC.importFiles, (_e, course: string, paths: string[]) => importFiles(courseDir(course), paths));

  ipcMain.handle(IPC.openFile, async (_e, course: string, fileName: string) => {
    const err = await shell.openPath(resolveMaterial(courseDir(course), fileName));
    if (err) throw new Error(err);
  });

  // Moves the file to the system Trash so it can be recovered.
  ipcMain.handle(IPC.trashFile, async (_e, course: string, fileName: string) => {
    await shell.trashItem(resolveMaterial(courseDir(course), fileName));
  });

  // Puts the last batch of auto-sorted files back in the Inbox.
  ipcMain.handle(IPC.undoOrganize, async (_e, course: string) => {
    const dir = courseDir(course);
    const moves = await undoLastOrganize(dir);
    await afterMoves(dir, moves);
    return moves.length;
  });

  ipcMain.handle(IPC.imageDataUrl, (_e, course: string, fileName: string) =>
    imagePreviewDataUrl(resolveMaterial(courseDir(course), fileName))
  );

  // Saves a screenshot into the course folder. The window sends the pasted image's bytes;
  // the "Paste screenshot" button sends nothing and we read the system clipboard here.
  ipcMain.handle(IPC.pasteScreenshot, async (_e, course: string, png?: Uint8Array) => {
    const dir = courseDir(course);
    if (png && png.length > 0) return saveScreenshot(dir, png);
    // Electron's clipboard API is async and W3C-style: find an item with an image type.
    for (const item of await clipboard.read()) {
      const type = item.types.find((t) => t.startsWith("image/"));
      if (!type) continue;
      const blob = (await item.getType(type)) as Blob;
      let bytes: Uint8Array = new Uint8Array(await blob.arrayBuffer());
      if (type !== "image/png") bytes = toPng(bytes);
      return saveScreenshot(dir, bytes);
    }
    throw new Error("No image on the clipboard. Take a screenshot with Cmd+Ctrl+Shift+4 (copies it), then paste.");
  });
}
