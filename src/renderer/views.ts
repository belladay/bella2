// Switching between the course, calendar and overview views, and between course tabs.
import { type Tab, type View, state } from "./state.js";
import { $ } from "./ui.js";
import { renderCourses } from "./courses.js";
import { hwTitle } from "./homework.js";
import { loadOverview } from "./overview.js";
import { loadCalendar } from "./calendar.js";
import { loadSettings } from "./settings.js";
import { loadContacts } from "./contacts.js";
import { loadToday } from "./today.js";
import { loadFocus } from "./focus.js";
import { loadProgress } from "./progress.js";

const courseView = $<HTMLDivElement>("course-view");
const calendarView = $<HTMLDivElement>("calendar-view");
const navCalendar = $<HTMLLIElement>("nav-calendar");
const navOverview = $<HTMLLIElement>("nav-overview");
const overviewView = $<HTMLDivElement>("overview-view");
const settingsView = $<HTMLDivElement>("settings-view");
const contactsView = $<HTMLDivElement>("contacts-view");
const navContacts = $<HTMLLIElement>("nav-contacts");
const assignmentView = $<HTMLDivElement>("assignment-view");
const summaryView = $<HTMLDivElement>("summary-view");
const todayView = $<HTMLDivElement>("today-view");
const focusView = $<HTMLDivElement>("focus-view");
const navFocus = $<HTMLLIElement>("nav-focus");
const navToday = $<HTMLLIElement>("nav-today");

export function showView(view: View) {
  state.view = view;
  todayView.classList.toggle("hidden", view !== "today");
  focusView.classList.toggle("hidden", view !== "focus");
  navFocus.classList.toggle("active", view === "focus");
  navToday.classList.toggle("active", view === "today");
  courseView.classList.toggle("hidden", view !== "course");
  calendarView.classList.toggle("hidden", view !== "calendar");
  navCalendar.classList.toggle("active", view === "calendar");
  overviewView.classList.toggle("hidden", view !== "overview");
  navOverview.classList.toggle("active", view === "overview");
  settingsView.classList.toggle("hidden", view !== "settings");
  contactsView.classList.toggle("hidden", view !== "contacts");
  assignmentView.classList.toggle("hidden", view !== "assignment");
  summaryView.classList.toggle("hidden", view !== "summary");
  navContacts.classList.toggle("active", view === "contacts");
  $("open-settings").classList.toggle("active", view === "settings");
  renderCourses();
  if (view !== "today") void loadProgress(); // Today loads it itself
  // Study time only counts while a course is open.
  void window.bella.setActiveCourse(view === "course" ? state.course : null);
  if (view === "today") void loadToday();
  if (view === "focus") void loadFocus();
  if (view === "calendar") void loadCalendar();
  if (view === "overview") void loadOverview();
  if (view === "settings") void loadSettings();
  if (view === "contacts") void loadContacts();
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
  $("tab-topics").classList.toggle("hidden", tab !== "topics");
  if (tab === "homework") hwTitle.focus();
  if (tab === "announcements") $<HTMLInputElement>("ann-title").focus();
}

navFocus.addEventListener("click", () => {
  if (!state.busy) showView("focus");
});

navToday.addEventListener("click", () => {
  if (!state.busy) showView("today");
});

navOverview.addEventListener("click", () => {
  if (!state.busy) showView("overview");
});

document.querySelectorAll<HTMLButtonElement>("#course-tabs .tab").forEach((b) => {
  b.addEventListener("click", () => showTab(b.dataset.tab as Tab));
});
$("open-settings").addEventListener("click", () => {
  if (!state.busy) showView("settings");
});
navContacts.addEventListener("click", () => {
  if (!state.busy) showView("contacts");
});
navCalendar.addEventListener("click", () => {
  if (!state.busy) showView("calendar");
});
