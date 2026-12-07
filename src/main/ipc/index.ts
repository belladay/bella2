import { IpcContext } from "./context";
import { registerCourseIpc } from "./courses";
import { registerFileIpc } from "./files";
import { registerChatIpc } from "./chat";
import { registerHomeworkIpc } from "./homework";
import { registerAnnouncementIpc } from "./announcements";
import { registerGradeIpc } from "./grades";
import { registerSuggestIpc } from "./suggest";
import { registerStudyIpc } from "./study";
import { registerSettingsIpc } from "./settings";
import { registerDetailsIpc } from "./details";
import { registerMenuIpc } from "./menu";
import { registerSummaryIpc } from "./summary";

/** Registers every IPC handler. One file per feature in this folder. */
export function registerIpc(ctx: IpcContext) {
  registerCourseIpc(ctx);
  registerFileIpc(ctx);
  registerChatIpc(ctx);
  registerHomeworkIpc();
  registerAnnouncementIpc();
  registerGradeIpc();
  registerSuggestIpc();
  registerStudyIpc(ctx);
  registerSettingsIpc(ctx);
  registerDetailsIpc(ctx);
  registerMenuIpc(ctx);
  registerSummaryIpc();
}
