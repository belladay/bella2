import { dialog, ipcMain } from "electron";
import fs from "fs/promises";
import { IPC } from "../../shared/types";
import { IpcContext } from "./context";
import { finishSetup, saveApiKey, saveCoursesDir, settingsStatus } from "../settings";

/** App settings: the API key, the courses folder, and first-run setup. */
export function registerSettingsIpc(ctx: IpcContext) {
  ipcMain.handle(IPC.settingsStatus, () => settingsStatus());
  ipcMain.handle(IPC.saveKey, async (_e, key: string | null) => {
    const status = await saveApiKey(key);
    if (status.source) ctx.organizeAll(); // files may have been waiting in an Inbox for a key
    return status;
  });
  ipcMain.handle(IPC.finishSetup, () => finishSetup());

  // Lets the user pick (or create) the folder that holds their courses.
  // Returns the new path, or null if they cancelled.
  ipcMain.handle(IPC.chooseCoursesDir, async () => {
    const opts: Electron.OpenDialogOptions = {
      title: "Choose where to keep your courses",
      buttonLabel: "Use this folder",
      properties: ["openDirectory", "createDirectory"],
    };
    const win = ctx.getWindow();
    const picked = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    if (picked.canceled || !picked.filePaths[0]) return null;
    const dir = picked.filePaths[0];
    await fs.mkdir(dir, { recursive: true });
    await saveCoursesDir(dir);
    ctx.coursesRootChanged();
    return dir;
  });
}
