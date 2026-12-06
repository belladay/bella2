// Switching between the course, calendar and overview views, and between course tabs.
import { type Tab, type View, state } from "./state.js";
import { $ } from "./ui.js";
import { renderCourses } from "./courses.js";
import { hwTitle } from "./homework.js";
import { loadOverview } from "./overview.js";
import { loadCalendar } from "./calendar.js";
import { loadSettings } from "./settings.js";

const courseView = $<HTMLDivElement>("course-view");
const calendarView = $<HTMLDivElement>("calendar-view");
const navCalendar = $<HTMLLIElement>("nav-calendar");
const navOverview = $<HTMLLIElement>("nav-overview");
const overviewView = $<HTMLDivElement>("overview-view");
const settingsView = $<HTMLDivElement>("settings-view");

export function showView(view: View) {
  state.view = view;
  courseView.classList.toggle("hidden", view !== "course");
  calendarView.classList.toggle("hidden", view !== "calendar");
  navCalendar.classList.toggle("active", view === "calendar");
  overviewView.classList.toggle("hidden", view !== "overview");
  navOverview.classList.toggle("active", view === "overview");
  settingsView.classList.toggle("hidden", view !== "settings");
  $("open-settings").classList.toggle("active", view === "settings");
  renderCourses();
  // Study time only counts while a course is open.
  void window.bella.setActiveCourse(view === "course" ? state.course : null);
  if (view === "calendar") void loadCalendar();
  if (view === "overview") void loadOverview();
  if (view === "settings") void loadSettings();
}

export function showTab(tab: Tab) {
  state.tab = tab;
  document.querySelectorAll<HTMLButtonElement>("#course-tabs .tab").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === tab);
  });
  $("tab-files").classList.toggle("hidden", tab !== "files");
  $("tab-homework").classList.toggle("hidden", tab !== "homework");
  $("tab-announcements").classList.toggle("hidden", tab !== "announcements");
  $("tab-grades").classList.toggle("hidden", tab !== "grades");
  if (tab === "homework") hwTitle.focus();
  if (tab === "announcements") $<HTMLInputElement>("ann-title").focus();
}

navOverview.addEventListener("click", () => {
  if (!state.busy) showView("overview");
});

document.querySelectorAll<HTMLButtonElement>("#course-tabs .tab").forEach((b) => {
  b.addEventListener("click", () => showTab(b.dataset.tab as Tab));
});
$("open-settings").addEventListener("click", () => {
  if (!state.busy) showView("settings");
});
navCalendar.addEventListener("click", () => {
  if (!state.busy) showView("calendar");
});
