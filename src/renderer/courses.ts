// Course list in the sidebar, selecting a course, and the new-course form.
import { type Tab, state } from "./state.js";
import { $, cleanError, el } from "./ui.js";
import { showTab, showView } from "./views.js";
import { loadFiles } from "./files.js";
import { renderChat } from "./chat.js";
import { loadHomework } from "./homework.js";
import { hideSuggestions, loadCourseInfo } from "./suggest.js";
import { loadGrades } from "./grades.js";
import { hideGradeImport } from "./gradeImport.js";
import { loadAnnouncements } from "./announcements.js";

const courseList = $<HTMLUListElement>("course-list");

export function renderCourses() {
  courseList.innerHTML = "";
  if (state.courses.length === 0) {
    const li = el("li", "empty-note", "No courses yet. Open the courses folder and add a folder per course.");
    courseList.appendChild(li);
    return;
  }
  for (const course of state.courses) {
    const li = el("li", undefined, course);
    li.title = course;
    if (state.view === "course" && course === state.course) li.classList.add("active");
    li.addEventListener("click", () => void selectCourse(course));
    courseList.appendChild(li);
  }
}

export async function loadCourses() {
  state.courses = await window.bella.listCourses();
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
  hideSuggestions();
  hideGradeImport();
  showView("course");
  showTab(tab);
  renderChat();
  await Promise.all([loadCourseInfo(), loadHomework(), loadAnnouncements(), loadGrades()]);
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
$<HTMLButtonElement>("new-course-btn").addEventListener("click", () =>
  toggleNewCourse(newCourseForm.classList.contains("hidden"))
);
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
