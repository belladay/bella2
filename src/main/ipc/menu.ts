import { dialog, ipcMain, Menu, MenuItemConstructorOptions } from "electron";
import { IPC } from "../../shared/types";
import { IpcContext } from "./context";

/** Native popups the window can show: a menu (e.g. an assignment's ⋮ menu) and an "Are you sure?" box. */
export function registerMenuIpc(ctx: IpcContext) {
  // "Are you sure?" before deleting anything. Resolves true if the student confirmed.
  ipcMain.handle(IPC.confirm, async (_e, opts: { message: string; detail?: string; confirmLabel?: string }) => {
    const box: Electron.MessageBoxOptions = {
      type: "warning",
      buttons: [String(opts.confirmLabel || "Delete").slice(0, 40), "Cancel"],
      defaultId: 1,
      cancelId: 1,
      message: String(opts.message).slice(0, 300),
      ...(opts.detail ? { detail: String(opts.detail).slice(0, 500) } : {}),
    };
    const win = ctx.getWindow();
    const { response } = win ? await dialog.showMessageBox(win, box) : await dialog.showMessageBox(box);
    return response === 0;
  });

  // A popup menu at the mouse. Resolves with the picked item's id, or null.
  ipcMain.handle(IPC.showMenu, (_e, items: { id: string; label: string; separatorBefore?: boolean }[]) => {
    return new Promise<string | null>((resolve) => {
      let picked = false;
      const template: MenuItemConstructorOptions[] = [];
      for (const item of items.slice(0, 20)) {
        if (item.separatorBefore && template.length) template.push({ type: "separator" });
        template.push({
          label: String(item.label).slice(0, 80),
          click: () => {
            picked = true;
            resolve(String(item.id));
          },
        });
      }
      const win = ctx.getWindow();
      // The close callback can run before a click is delivered, so give the click a moment.
      Menu.buildFromTemplate(template).popup({
        ...(win ? { window: win } : {}),
        callback: () => setTimeout(() => !picked && resolve(null), 50),
      });
    });
  });
}
