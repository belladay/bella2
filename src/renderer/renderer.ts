// Entry point for the Bella 2 window. Each screen lives in its own module;
// this file loads them, listens for folder changes, and starts the app.
// Talks to the main process only through window.bella (see preload.ts).
import { state } from "./state.js";
import { $ } from "./ui.js";
import { renderChat } from "./chat.js";
import { loadCourses, selectCourse } from "./courses.js";
import { loadFiles, renderFiles } from "./files.js";
import { resetDueDate } from "./homework.js";
import { loadCalendar } from "./calendar.js";
import { runSetupIfNeeded } from "./settings.js";
// Screens that only wire up their own buttons on load.
import "./suggest.js";
import "./grades.js";
import "./gradeImport.js";
import "./announcements.js";
import "./overview.js";

window.bella.onLibraryChanged(async (course) => {
  await loadCourses();
  if (state.view === "calendar") await loadCalendar();
  if (state.course && (course === null || course === state.course)) await loadFiles(true);
  else if (!state.course) renderFiles();
});

(async () => {
  // First launch: ask for the API key and courses folder before anything else.
  await runSetupIfNeeded();
  resetDueDate();
  $<HTMLDivElement>("courses-root").textContent = await window.bella.getCoursesRoot();
  await loadCourses();
  if (state.courses.length > 0) await selectCourse(state.courses[0]);
  else {
    renderFiles();
    renderChat();
  }
})();
