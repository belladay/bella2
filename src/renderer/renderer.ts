// Entry point for the Bella 2 window. Each screen lives in its own module;
// this file loads them, listens for folder changes, and starts the app.
// Talks to the main process only through window.bella (see preload.ts).
import { state } from "./state.js";
import { $, toast } from "./ui.js";
import { renderChat } from "./chat.js";
import { loadCourses } from "./courses.js";
import { loadFiles, renderFiles } from "./files.js";
import { resetDueDate } from "./homework.js";
import { loadCalendar } from "./calendar.js";
import { runSetupIfNeeded } from "./settings.js";
import { loadDetails } from "./details.js";
import { loadContacts } from "./contacts.js";
import { loadToday } from "./today.js";
import { loadTopics } from "./topics.js";
import { showView } from "./views.js";
// Screens that only wire up their own buttons on load.
import "./suggest.js";
import "./grades.js";
import "./gradeImport.js";
import "./announcements.js";
import "./overview.js";

// Files dropped in a course's Inbox were sorted into its folders in the background.
window.bella.onOrganized(({ course, count }) => {
  const files = `${count} file${count === 1 ? "" : "s"}`;
  toast(`Sorted ${files} out of ${course}'s Inbox`, {
    label: "Undo",
    run: async () => {
      const back = await window.bella.undoOrganize(course);
      toast(back ? `Put ${back} file${back === 1 ? "" : "s"} back in the Inbox` : "Nothing to put back");
    },
  });
});

window.bella.onLibraryChanged(async (course) => {
  await loadCourses();
  if (state.view === "contacts") await loadContacts();
  if (state.showDetails && course === state.course) await loadDetails();
  if (state.view === "calendar") await loadCalendar();
  if (state.view === "today") await loadToday();
  if (state.course && course === state.course) await loadTopics();
  if (state.course && (course === null || course === state.course)) await loadFiles(true);
  else if (!state.course) renderFiles();
});

(async () => {
  // First launch: ask for the API key and courses folder before anything else.
  await runSetupIfNeeded();
  resetDueDate();
  $<HTMLDivElement>("courses-root").textContent = await window.bella.getCoursesRoot();
  await loadCourses();
  // The app opens on Today; courses are one click away in the sidebar.
  renderFiles();
  renderChat();
  showView("today");
})();
