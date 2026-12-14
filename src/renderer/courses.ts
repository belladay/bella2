// Course list in the sidebar, selecting a course, and the new-course form.
import { loadCourseBanner } from "./courseBanner.js";
import { loadTopics } from "./topics.js";
import { type Tab, state } from "./state.js";
import { $, cleanError, courseColor, el, toast } from "./ui.js";
import { showTab, showView } from "./views.js";
import { loadFiles, renderFiles } from "./files.js";
import { loadCourseChat, renderChat } from "./chat.js";
import { closeDetails } from "./details.js";
import { loadHomework } from "./homework.js";
import { hideSuggestions, loadCourseInfo } from "./suggest.js";
import { loadGrades } from "./grades.js";
import { hideGradeImport } from "./gradeImport.js";
import { loadAnnouncements } from "./announcements.js";

const courseList = $<HTMLUListElement>("course-list");

/** Course being renamed in the sidebar, if any. */
let renaming: string | null = null;

export function renderCourses() {
  // Don't wipe a rename that's being typed when the folder watcher refreshes the list.
  if (renaming && courseList.querySelector(".course-rename")) return;
  courseList.innerHTML = "";
  if (state.courses.length === 0) {
    const li = el("li", "empty-note", "No courses yet. Open the courses folder and add a folder per course.");
    courseList.appendChild(li);
    return;
  }
  for (const course of state.courses) {
    courseList.appendChild(course === renaming ? renameRow(course) : courseRow(course));
  }
}

function courseRow(course: string) {
  const li = el("li", "course-row");
  li.title = course;
  if (state.view === "course" && course === state.course) li.classList.add("active");
  const more = el("button", "course-more", "⋯");
  more.title = "Rename, show in Finder, or move to Trash";
  more.addEventListener("click", (e) => {
    e.stopPropagation();
    void openCourseMenu(course);
  });
  const dot = el("span", "course-dot");
  dot.style.background = courseColor(course);
  li.append(dot, el("span", "course-name", course), more);
  li.addEventListener("click", () => void selectCourse(course));
  li.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    void openCourseMenu(course);
  });
  return li;
}

/** The sidebar row turned into a text box. Enter saves, Escape or clicking away cancels. */
function renameRow(course: string) {
  const li = el("li", "course-rename");
  const input = el("input");
  input.type = "text";
  input.value = course;
  input.maxLength = 120;
  const error = el("div", "new-course-error hidden");
  li.append(input, error);
  let saving = false;
  const cancel = () => {
    if (saving || renaming !== course) return;
    renaming = null;
    li.remove(); // so renderCourses doesn't think a rename is still open
    renderCourses();
  };
  input.addEventListener("keydown", async (e) => {
    if (e.key === "Escape") return cancel();
    if (e.key !== "Enter") return;
    e.preventDefault();
    saving = true;
    try {
      const name = await window.bella.renameCourse(course, input.value);
      renaming = null;
      li.remove();
      await courseRenamed(course, name);
    } catch (err) {
      saving = false;
      error.textContent = cleanError(err);
      error.classList.remove("hidden");
      input.focus();
    }
  });
  input.addEventListener("blur", () => setTimeout(cancel, 100));
  setTimeout(() => {
    input.focus();
    input.select();
  });
  return li;
}

async function openCourseMenu(course: string) {
  if (state.busy) return;
  const choice = await window.bella.courseMenu(course);
  if (choice === "rename") {
    renaming = course;
    renderCourses();
  } else if (choice === "trash") {
    try {
      if (!(await window.bella.trashCourse(course))) return;
      const wasOpen = state.course === course;
      forgetCourse(course);
      toast(`Moved ${course} to the Trash`);
      await loadCourses();
      // The open course is gone: move to the first one left, or show the empty state.
      if (wasOpen) {
        if (state.courses[0]) await selectCourse(state.courses[0], "files");
        else {
          renderFiles();
          renderChat();
        }
      }
    } catch (err) {
      toast(cleanError(err));
    }
  }
}

/** Drops in-memory chats and file lists kept under a course's name. */
function forgetCourse(course: string) {
  state.chats.delete(course);
  state.knownFiles.delete(course);
}

async function courseRenamed(oldName: string, newName: string) {
  const wasOpen = state.course === oldName;
  forgetCourse(oldName);
  if (wasOpen) state.course = newName;
  await loadCourses();
  if (wasOpen) await selectCourse(newName, state.tab);
}

export async function loadCourses() {
  [state.courses, state.courseColors] = await Promise.all([window.bella.listCourses(), window.bella.details.colors()]);
  if (state.course && !state.courses.includes(state.course)) {
    state.course = null;
    state.file = null;
    state.files = [];
    state.homework = [];
  }
  renderCourses();
}

export async function selectCourse(course: string, tab: Tab = state.tab) {
  if (state.busy) return;
  state.course = course;
  state.file = null;
  state.syllabus = undefined;
  state.openAssessment = null;
  state.grades = null;
  state.topics = null;
  closeDetails();
  hideSuggestions();
  hideGradeImport();
  showView("course");
  showTab(tab);
  renderChat();
  await Promise.all([loadCourseBanner(), loadCourseInfo(), loadHomework(), loadAnnouncements(), loadGrades(), loadTopics(), loadCourseChat()]);
  await loadFiles();
}

// New course form in the sidebar.
const newCourseForm = $<HTMLFormElement>("new-course-form");
const newCourseName = $<HTMLInputElement>("new-course-name");
const newCourseError = $("new-course-error");
function toggleNewCourse(show: boolean) {
  newCourseForm.classList.toggle("hidden", !show);
  newCourseError.classList.add("hidden");
  newCourseName.value = "";
  if (show) newCourseName.focus();
}
$<HTMLButtonElement>("new-course-btn").addEventListener("click", () => {
  setCoursesOpen(true);
  toggleNewCourse(newCourseForm.classList.contains("hidden"));
});

// The Courses list can be folded away; open by default, remembered between launches.
const coursesToggle = $<HTMLButtonElement>("courses-toggle");
const COLLAPSED_KEY = "bella.coursesCollapsed";
function setCoursesOpen(open: boolean) {
  courseList.classList.toggle("hidden", !open);
  if (!open) toggleNewCourse(false);
  coursesToggle.setAttribute("aria-expanded", String(open));
  coursesToggle.classList.toggle("collapsed", !open);
  try {
    localStorage.setItem(COLLAPSED_KEY, open ? "0" : "1");
  } catch {
    // Storage can be unavailable; the list just opens next time.
  }
}
coursesToggle.addEventListener("click", () => setCoursesOpen(courseList.classList.contains("hidden")));
try {
  if (localStorage.getItem(COLLAPSED_KEY) === "1") setCoursesOpen(false);
} catch {
  // ignore
}
newCourseName.addEventListener("keydown", (e) => {
  if (e.key === "Escape") toggleNewCourse(false);
});
newCourseForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const name = await window.bella.createCourse(newCourseName.value);
    toggleNewCourse(false);
    await loadCourses();
    await selectCourse(name, "files");
  } catch (err) {
    newCourseError.textContent = cleanError(err);
    newCourseError.classList.remove("hidden");
  }
});

$<HTMLButtonElement>("open-folder").addEventListener("click", () => window.bella.openCoursesFolder());
