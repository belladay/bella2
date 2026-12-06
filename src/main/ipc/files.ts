import { clipboard, dialog, ipcMain, shell } from "electron";
import fs from "fs/promises";
import path from "path";
import { CourseFile, IPC } from "../../shared/types";
import { courseDir } from "../config";
import { imagePreviewDataUrl, toPng } from "../images";
import { IpcContext } from "./context";
import { importPdfs, isImage, listMaterials, resolveMaterial } from "../../engine/course";
import { saveScreenshot } from "../../engine/screenshots";

/** Course files: listing, adding PDFs, opening, trashing, previews and pasted screenshots. */
export function registerFileIpc(ctx: IpcContext) {
  ipcMain.handle(IPC.listFiles, async (_e, course: string): Promise<CourseFile[]> => {
    const dir = courseDir(course);
    const names = await listMaterials(dir);
    return Promise.all(
      names.map(async (name) => ({
        name,
        sizeBytes: (await fs.stat(path.join(dir, name))).size,
        kind: isImage(name) ? ("image" as const) : ("pdf" as const),
      }))
    );
  });

  ipcMain.handle(IPC.pickPdfs, async (_e, course: string) => {
    const dir = courseDir(course);
    const opts: Electron.OpenDialogOptions = {
      title: `Add PDFs to ${course}`,
      properties: ["openFile", "multiSelections"],
      filters: [{ name: "PDF", extensions: ["pdf"] }],
    };
    const win = ctx.getWindow();
    const picked = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    if (picked.canceled) return [];
    return importPdfs(dir, picked.filePaths);
  });

  ipcMain.handle(IPC.importPdfs, (_e, course: string, paths: string[]) => importPdfs(courseDir(course), paths));

  ipcMain.handle(IPC.openFile, async (_e, course: string, fileName: string) => {
    const err = await shell.openPath(resolveMaterial(courseDir(course), fileName));
    if (err) throw new Error(err);
  });

  // Moves the file to the system Trash so it can be recovered.
  ipcMain.handle(IPC.trashFile, async (_e, course: string, fileName: string) => {
    await shell.trashItem(resolveMaterial(courseDir(course), fileName));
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
