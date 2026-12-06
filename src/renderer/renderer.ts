// Renderer script for the Bella 2 window. Talks to the main process only
// through window.bella (see preload.ts).
import { describeDue, dueStatus, formatShortDate, parseISODate, toISODate, todayISO } from "./dates.js";

interface ChatMessage {
  role: "user" | "bella" | "error";
  text: string;
}

type View = "course" | "calendar" | "overview";
type Tab = "files" | "homework" | "grades" | "announcements";

const state = {
  view: "course" as View,
  tab: "files" as Tab,
  courses: [] as string[],
  files: [] as BellaCourseFile[],
  course: null as string | null,
  file: null as string | null,
  busy: false,
  homework: [] as BellaHomework[],
  allHomework: [] as BellaHomework[],
  announcements: [] as BellaAnnouncement[],
  recentAnnouncements: [] as BellaAnnouncement[],
  syllabus: undefined as string | undefined,
  grades: null as null | { grades: { target?: number; assessments: BellaAssessment[] }; summary: BellaGradeSummary },
  openAssessment: null as string | null,
  suggesting: false,
  calMonth: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  // Conversation per course/file, kept while the app is open.
  chats: new Map<string, ChatMessage[]>(),
  knownFiles: new Map<string, Set<string>>(),
};

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const courseList = $<HTMLUListElement>("course-list");
const fileList = $<HTMLUListElement>("file-list");
const filesTitle = $<HTMLHeadingElement>("files-title");
const filesCount = $<HTMLSpanElement>("files-count");
const filesEmpty = $<HTMLDivElement>("files-empty");
const chatTitle = $<HTMLHeadingElement>("chat-title");
const messages = $<HTMLDivElement>("messages");
const form = $<HTMLFormElement>("ask-form");
const questionBox = $<HTMLTextAreaElement>("question");
const sendButton = $<HTMLButtonElement>("send");
const courseView = $<HTMLDivElement>("course-view");
const calendarView = $<HTMLDivElement>("calendar-view");
const navCalendar = $<HTMLLIElement>("nav-calendar");
const navOverview = $<HTMLLIElement>("nav-overview");
const overviewView = $<HTMLDivElement>("overview-view");
const hwForm = $<HTMLFormElement>("hw-form");
const hwTitle = $<HTMLInputElement>("hw-title");
const hwDate = $<HTMLInputElement>("hw-date");
const hwTime = $<HTMLInputElement>("hw-time");
const hwError = $<HTMLDivElement>("hw-error");
const hwList = $<HTMLDivElement>("hw-list");
const hwBadge = $<HTMLSpanElement>("hw-badge");
const clearChatButton = $<HTMLButtonElement>("clear-chat");
clearChatButton.addEventListener("click", () => void clearCurrentChat());

// ---------- helpers ----------

function chatKey(): string | null {
  return state.course && state.file ? `${state.course}/${state.file}` : null;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Light formatting for answers: **bold** and `code`, everything else as plain text. */
function formatAnswer(text: string): string {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
}

/** Errors thrown in the main process arrive wrapped; keep just the message. */
function cleanError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
}

const COURSE_COLORS = ["#3f7d63", "#8a5a44", "#4a6a8a", "#7a5c8e", "#9a6a12", "#5f7a3a", "#a04f5f", "#3d7a7a"];
function courseColor(course: string): string {
  // Courses get colors in sidebar order so neighbours never match; unknown names fall back to a hash.
  const idx = state.courses.indexOf(course);
  if (idx >= 0) return COURSE_COLORS[idx % COURSE_COLORS.length];
  let h = 0;
  for (const c of course) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COURSE_COLORS[h % COURSE_COLORS.length];
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

// ---------- view switching ----------

function showView(view: View) {
  state.view = view;
  courseView.classList.toggle("hidden", view !== "course");
  calendarView.classList.toggle("hidden", view !== "calendar");
  navCalendar.classList.toggle("active", view === "calendar");
  overviewView.classList.toggle("hidden", view !== "overview");
  navOverview.classList.toggle("active", view === "overview");
  renderCourses();
  // Study time only counts while a course is open.
  void window.bella.setActiveCourse(view === "course" ? state.course : null);
  if (view === "calendar") void loadCalendar();
  if (view === "overview") void loadOverview();
}

function showTab(tab: Tab) {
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

// ---------- courses & files ----------

function renderCourses() {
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

function renderFiles(newNames: Set<string> = new Set()) {
  fileList.innerHTML = "";
  filesTitle.textContent = state.course ?? "Files";
  filesCount.textContent = state.course ? `${state.files.length} file${state.files.length === 1 ? "" : "s"}` : "";

  if (!state.course) {
    filesEmpty.textContent = "Pick a course.";
    filesEmpty.classList.remove("hidden");
    return;
  }
  if (state.files.length === 0) {
    filesEmpty.textContent = "Nothing here yet. Add PDFs, drag them in, or paste a screenshot with Cmd+V.";
    filesEmpty.classList.remove("hidden");
    return;
  }
  filesEmpty.classList.add("hidden");
  for (const f of state.files) {
    const li = el("li");
    if (f.name === state.file) li.classList.add("active");
    if (newNames.has(f.name)) li.classList.add("new");
    const row = el("div", "file-row");
    row.appendChild(el("span", "name", f.name));
    const isSyllabus = f.name === state.syllabus;
    if (isSyllabus) row.appendChild(el("span", "syllabus-tag", "Syllabus"));
    if (f.kind === "image") row.appendChild(el("span", "kind-tag", "Image"));
    const metaRow = el("div", "file-row");
    metaRow.append(el("span", "meta", formatSize(f.sizeBytes)), fileActions(f.name, isSyllabus, f.kind));
    li.append(row, metaRow);
    li.title = "Double-click to open the PDF";
    li.addEventListener("dblclick", () => void openPdf(f.name));
    li.addEventListener("click", () => void selectFile(f.name));
    fileList.appendChild(li);
  }
}

async function loadCourses() {
  state.courses = await window.bella.listCourses();
  if (state.course && !state.courses.includes(state.course)) {
    state.course = null;
    state.file = null;
    state.files = [];
    state.homework = [];
  }
  renderCourses();
}

async function loadFiles(highlightNew = false) {
  if (!state.course) {
    state.files = [];
    renderFiles();
    return;
  }
  const course = state.course;
  const files = await window.bella.listFiles(course);
  if (course !== state.course) return; // user switched while loading
  state.files = files;

  const names = new Set(files.map((f) => f.name));
  const known = state.knownFiles.get(course);
  const fresh = new Set<string>();
  if (highlightNew && known) for (const n of names) if (!known.has(n)) fresh.add(n);
  state.knownFiles.set(course, names);

  if (state.file && !names.has(state.file)) state.file = null;
  renderFiles(fresh);
  renderChat();
}

async function selectCourse(course: string, tab: Tab = state.tab) {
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

async function selectFile(name: string) {
  if (state.busy) return;
  state.file = name;
  renderFiles();
  const course = state.course!;
  const key = `${course}/${name}`;
  if (!state.chats.has(key)) {
    // Load the saved conversation for this file from disk the first time it's opened.
    const saved = await window.bella.chat.load(course, name);
    state.chats.set(key, saved.map((m) => ({ role: m.role, text: m.text })));
  }
  if (state.file !== name || state.course !== course) return;
  renderChat();
  void showImagePreview(course, name);
  questionBox.focus();
}

const imagePreview = $("image-preview");
const imagePreviewImg = $<HTMLImageElement>("image-preview-img");
imagePreviewImg.addEventListener("click", () => {
  if (state.file) void openPdf(state.file);
});

async function showImagePreview(course: string, name: string) {
  const file = state.files.find((f) => f.name === name);
  if (!file || file.kind !== "image") {
    imagePreview.classList.add("hidden");
    imagePreviewImg.removeAttribute("src");
    return;
  }
  const url = await window.bella.imageDataUrl(course, name);
  if (state.file !== name || state.course !== course) return;
  if (url) {
    imagePreviewImg.src = url;
    imagePreviewImg.title = "Click to open full size";
    imagePreview.classList.remove("hidden");
  }
}

async function clearCurrentChat() {
  const key = chatKey();
  if (!key || !state.course || !state.file || state.busy) return;
  await window.bella.chat.clear(state.course, state.file);
  state.chats.set(key, []);
  renderChat();
}

// ---------- chat ----------

function renderChat() {
  const key = chatKey();
  chatTitle.textContent = state.file ? `Asking about: ${state.file}` : "Pick a file to start";
  const isImageFile = state.files.find((f) => f.name === state.file)?.kind === "image";
  questionBox.placeholder = isImageFile ? "Ask a question about this screenshot…" : "Ask a question about this file…";
  if (!state.file) imagePreview.classList.add("hidden");
  questionBox.disabled = !state.file || state.busy;
  sendButton.disabled = !state.file || state.busy;
  messages.innerHTML = "";

  const history = key ? state.chats.get(key) ?? [] : [];
  clearChatButton.classList.toggle("hidden", history.length === 0 || state.busy);
  if (!key || history.length === 0) {
    messages.appendChild(
      el(
        "div",
        "empty",
        state.file
          ? "Ask anything about this file. Answers come only from what's in it."
          : "Choose a course on the left, then a PDF. Answers come only from that file."
      )
    );
  }
  for (const m of history) {
    const div = el("div", `msg ${m.role}`);
    if (m.role === "bella") div.innerHTML = formatAnswer(m.text);
    else div.textContent = m.text;
    messages.appendChild(div);
  }
  if (state.busy && key) messages.appendChild(el("div", "msg bella thinking", "Reading the file and thinking…"));
  messages.scrollTop = messages.scrollHeight;
}

async function ask(question: string) {
  const key = chatKey();
  if (!key || !state.course || !state.file) return;
  const history = state.chats.get(key) ?? [];
  history.push({ role: "user", text: question });
  state.chats.set(key, history);
  state.busy = true;
  renderChat();

  const result = await window.bella.ask(state.course, state.file, question);
  history.push(
    result.ok
      ? { role: "bella", text: result.answer || "(No answer came back.)" }
      : { role: "error", text: result.error || "Something went wrong." }
  );
  state.busy = false;
  renderChat();
  questionBox.focus();
}

// ---------- homework ----------

function homeworkRow(h: BellaHomework, course: string, opts: { showCourse?: boolean; onOpen?: () => void } = {}) {
  const status = dueStatus(h);
  const row = el("div", `hw-item${h.done ? " done" : ""}`);

  const check = el("input");
  check.type = "checkbox";
  check.checked = h.done;
  check.title = h.done ? "Mark as not done" : "Mark as done";
  check.addEventListener("click", (e) => e.stopPropagation());
  check.addEventListener("change", () => void toggleHomework(course, h.id, check.checked));

  const body = el("div", "hw-body");
  const title = el("div", "hw-title");
  if (opts.showCourse) {
    const tag = el("span", "course-tag", course);
    tag.style.background = courseColor(course);
    title.appendChild(tag);
  }
  title.appendChild(document.createTextNode(h.title));
  const dueClass = status === "overdue" ? " overdue" : status === "soon" ? " soon" : "";
  body.append(title, el("div", `hw-due${dueClass}`, describeDue(h)));
  if (h.notes) body.appendChild(el("div", "suggest-notes", h.notes));
  row.append(check, body);

  if (!opts.showCourse) {
    const del = el("button", "hw-delete", "×");
    del.title = "Delete";
    del.addEventListener("click", () => void removeHomework(course, h.id));
    row.appendChild(del);
  }
  if (opts.onOpen) row.addEventListener("click", opts.onOpen);
  return row;
}

function renderHomework() {
  hwList.innerHTML = "";
  const open = state.homework.filter((h) => !h.done);
  const done = state.homework.filter((h) => h.done);
  const overdue = open.filter((h) => dueStatus(h) === "overdue");

  hwBadge.textContent = String(open.length);
  hwBadge.classList.toggle("hidden", open.length === 0);
  hwBadge.classList.toggle("warn", overdue.length > 0);

  if (!state.course) return;
  if (state.homework.length === 0) {
    hwList.appendChild(el("div", "empty", "Nothing due. Add homework above and it shows up here and on the calendar."));
    return;
  }
  const groups: [string, BellaHomework[]][] = [
    ["Overdue", overdue],
    ["To do", open.filter((h) => dueStatus(h) !== "overdue")],
    ["Done", done],
  ];
  for (const [label, items] of groups) {
    if (items.length === 0) continue;
    hwList.appendChild(el("div", "hw-group", label));
    for (const h of items) hwList.appendChild(homeworkRow(h, state.course));
  }
}

async function loadHomework() {
  if (!state.course) {
    state.homework = [];
    renderHomework();
    return;
  }
  const course = state.course;
  const items = await window.bella.homework.list(course);
  if (course !== state.course) return;
  state.homework = items;
  renderHomework();
}

async function refreshAfterHomeworkChange() {
  if (state.view === "calendar") await loadCalendar();
  else await loadHomework();
}

async function toggleHomework(course: string, id: string, done: boolean) {
  await window.bella.homework.update(course, id, { done });
  await refreshAfterHomeworkChange();
}

async function removeHomework(course: string, id: string) {
  await window.bella.homework.remove(course, id);
  await refreshAfterHomeworkChange();
}

hwForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.course) return;
  hwError.classList.add("hidden");
  const title = hwTitle.value.trim();
  if (!title) return showHwError("Give it a title.");
  if (!hwDate.value) return showHwError("Pick a due date.");
  try {
    await window.bella.homework.add(state.course, {
      title,
      dueDate: hwDate.value,
      ...(hwTime.value ? { dueTime: hwTime.value } : {}),
    });
    hwTitle.value = "";
    hwTime.value = "";
    await loadHomework();
    hwTitle.focus();
  } catch (err) {
    showHwError(cleanError(err));
  }
});

function showHwError(msg: string) {
  hwError.textContent = msg;
  hwError.classList.remove("hidden");
}

// ---------- course material ----------

let toastTimer: ReturnType<typeof setTimeout> | undefined;
function toast(message: string) {
  document.querySelector(".toast")?.remove();
  const t = el("div", "toast", message);
  document.body.appendChild(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 2800);
}

function fileActions(fileName: string, isSyllabus: boolean, kind: "pdf" | "image" = "pdf") {
  const box = el("div", "file-actions");
  const action = (label: string, title: string, run: (btn: HTMLButtonElement) => void) => {
    const b = el("button", "file-action", label);
    b.title = title;
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      run(b);
    });
    b.addEventListener("dblclick", (e) => e.stopPropagation());
    box.appendChild(b);
  };
  action("Open", kind === "image" ? "Open in your image viewer" : "Open in your PDF viewer", () => void openPdf(fileName));
  if (kind === "pdf") action(
    isSyllabus ? "Unmark syllabus" : "Set as syllabus",
    isSyllabus ? "Stop treating this file as the syllabus" : "Use this file as the course syllabus",
    () => void markSyllabus(isSyllabus ? null : fileName)
  );
  // Two clicks to trash: the first turns the button into "Confirm".
  action("Trash", "Move this PDF to the Trash", (b) => {
    if (b.classList.contains("confirm")) return void trashPdf(fileName);
    b.classList.add("confirm");
    b.textContent = "Confirm trash";
    setTimeout(() => {
      b.classList.remove("confirm");
      b.textContent = "Trash";
    }, 3000);
  });
  return box;
}

async function openPdf(fileName: string) {
  if (!state.course) return;
  try {
    await window.bella.openFile(state.course, fileName);
  } catch (err) {
    toast(cleanError(err));
  }
}

async function trashPdf(fileName: string) {
  if (!state.course) return;
  try {
    await window.bella.trashFile(state.course, fileName);
    if (state.syllabus === fileName) await markSyllabus(null);
    toast(`Moved ${fileName} to the Trash`);
    await loadFiles();
  } catch (err) {
    toast(cleanError(err));
  }
}

function reportImported(names: string[]) {
  if (names.length === 0) return toast("No PDFs were added");
  toast(names.length === 1 ? `Added ${names[0]}` : `Added ${names.length} PDFs`);
  void loadFiles(true);
}

$<HTMLButtonElement>("add-pdfs").addEventListener("click", async () => {
  if (!state.course) return;
  try {
    const names = await window.bella.pickPdfs(state.course);
    if (names.length) reportImported(names);
  } catch (err) {
    toast(cleanError(err));
  }
});

// Drag PDFs from Finder onto the files pane.
const filesPane = $("files-pane");
const dropOverlay = $("drop-overlay");
let dragDepth = 0;
filesPane.addEventListener("dragenter", (e) => {
  if (!state.course || !e.dataTransfer?.types.includes("Files")) return;
  dragDepth++;
  dropOverlay.classList.remove("hidden");
});
filesPane.addEventListener("dragleave", () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlay.classList.add("hidden");
});
filesPane.addEventListener("dragover", (e) => e.preventDefault());
filesPane.addEventListener("drop", async (e) => {
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.classList.add("hidden");
  if (!state.course || !e.dataTransfer) return;
  const paths = Array.from(e.dataTransfer.files)
    .map((f) => window.bella.pathForFile(f))
    .filter((p) => p.toLowerCase().endsWith(".pdf"));
  if (paths.length === 0) return toast("Only PDFs can be added");
  try {
    reportImported(await window.bella.importPdfs(state.course, paths));
  } catch (err) {
    toast(cleanError(err));
  }
});
// Stop the window from navigating to a file dropped anywhere else.
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => e.preventDefault());

// ---------- pasting screenshots ----------

/** Saves a screenshot to the current course, then opens it in Files. */
async function saveScreenshotToCourse(png?: Uint8Array): Promise<string | null> {
  if (!state.course) return null;
  const course = state.course;
  try {
    const name = await window.bella.pasteScreenshot(course, png);
    toast(`Saved ${name}`);
    await loadFiles(true);
    return name;
  } catch (err) {
    toast(cleanError(err));
    return null;
  }
}

$<HTMLButtonElement>("paste-shot").addEventListener("click", async () => {
  const name = await saveScreenshotToCourse();
  if (name && state.tab === "files") await selectFile(name);
});

// Cmd+V anywhere in a course (outside text boxes) saves a clipboard image.
document.addEventListener("paste", async (e) => {
  if (state.view !== "course" || !state.course) return;
  const target = e.target as HTMLElement | null;
  if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
  const item = Array.from(e.clipboardData?.items ?? []).find((i) => i.type.startsWith("image/"));
  const blob = item?.getAsFile();
  if (!blob) return;
  e.preventDefault();
  const png = new Uint8Array(await blob.arrayBuffer());
  const name = await saveScreenshotToCourse(png);
  if (!name) return;
  if (state.tab === "grades") onGradesScreenshot(name);
  else {
    showTab("files");
    await selectFile(name);
  }
});

/** Hook for the grades import (filled in by the grades section). */
let onGradesScreenshot: (fileName: string) => void = () => {};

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

// ---------- syllabus & suggested tasks ----------

async function loadCourseInfo() {
  if (!state.course) return;
  const course = state.course;
  const info = await window.bella.courseInfo(course);
  if (course !== state.course) return;
  state.syllabus = info.syllabus;
  renderSuggestHint();
}

async function markSyllabus(fileName: string | null) {
  if (!state.course) return;
  const info = await window.bella.setSyllabus(state.course, fileName);
  state.syllabus = info.syllabus;
  renderFiles();
  renderSuggestHint();
}

function renderSuggestHint() {
  const hint = $("suggest-hint");
  hint.textContent = state.syllabus
    ? `Uses the syllabus plus your other course PDFs.`
    : "Uses your course PDFs. Mark the syllabus in Files for better picks.";
}

const suggestBtn = $<HTMLButtonElement>("suggest-btn");
const suggestPanel = $<HTMLDivElement>("suggest-panel");

function hideSuggestions() {
  suggestPanel.classList.add("hidden");
  suggestPanel.innerHTML = "";
}

async function runSuggestions() {
  if (!state.course || state.suggesting) return;
  const course = state.course;
  state.suggesting = true;
  suggestBtn.disabled = true;
  suggestBtn.textContent = "Reading course material…";
  hideSuggestions();
  try {
    const result = await window.bella.suggestTasks(course);
    if (course !== state.course) return;
    renderSuggestions(course, result);
  } finally {
    state.suggesting = false;
    suggestBtn.disabled = false;
    suggestBtn.textContent = "✦ Suggest tasks";
  }
}

function renderSuggestions(course: string, result: BellaSuggestResult) {
  suggestPanel.innerHTML = "";
  suggestPanel.classList.remove("hidden");

  if (!result.ok) {
    suggestPanel.appendChild(el("div", "suggest-error", result.error || "Something went wrong."));
    const actions = el("div", "suggest-actions");
    const close = el("button", "text-btn", "Dismiss");
    close.addEventListener("click", hideSuggestions);
    actions.appendChild(close);
    suggestPanel.appendChild(actions);
    return;
  }

  const tasks = result.tasks ?? [];
  let head = tasks.length
    ? `${tasks.length} suggestion${tasks.length === 1 ? "" : "s"} from ${(result.usedFiles ?? []).join(", ")}.`
    : "No new tasks found in the course material.";
  if (result.skippedFiles?.length) head += ` Skipped (too long to fit): ${result.skippedFiles.join(", ")}.`;
  if (tasks.some((t) => !t.dueDate)) head += " Pick a date for any without one.";
  suggestPanel.appendChild(el("div", "suggest-head", head));

  const rows: { task: BellaSuggestedTask; check: HTMLInputElement; date: HTMLInputElement }[] = [];
  for (const task of tasks) {
    const row = el("div", "suggest-row");
    const check = el("input");
    check.type = "checkbox";
    check.checked = true;
    const body = el("div", "suggest-body");
    body.appendChild(el("div", "hw-title", task.title));
    if (task.notes) body.appendChild(el("div", "suggest-notes", task.notes));
    const date = el("input");
    date.type = "date";
    date.value = task.dueDate ?? "";
    date.title = "Due date";
    body.appendChild(date);
    row.append(check, body);
    suggestPanel.appendChild(row);
    rows.push({ task, check, date });
  }

  const actions = el("div", "suggest-actions");
  const dismiss = el("button", "text-btn", "Dismiss");
  dismiss.addEventListener("click", hideSuggestions);
  actions.appendChild(dismiss);
  if (rows.length) {
    const add = el("button", "primary", "Add selected");
    add.addEventListener("click", async () => {
      const chosen = rows.filter((r) => r.check.checked);
      let missing = false;
      for (const r of chosen) {
        r.date.classList.toggle("missing", !r.date.value);
        if (!r.date.value) missing = true;
      }
      if (missing || chosen.length === 0) return;
      for (const r of chosen) {
        await window.bella.homework.add(course, {
          title: r.task.title,
          dueDate: r.date.value,
          ...(r.task.dueTime && r.date.value === r.task.dueDate ? { dueTime: r.task.dueTime } : {}),
          ...(r.task.notes ? { notes: r.task.notes } : {}),
        });
      }
      hideSuggestions();
      await loadHomework();
    });
    actions.appendChild(add);
  }
  suggestPanel.appendChild(actions);
}

suggestBtn.addEventListener("click", () => void runSuggestions());

// ---------- grades ----------

const pct = (n: number) => `${(Math.round(n * 10) / 10).toFixed(1)}%`;

async function loadGrades() {
  if (!state.course) return;
  const course = state.course;
  const data = await window.bella.grades.load(course);
  if (course !== state.course) return;
  state.grades = data;
  renderGrades();
}

function renderGradeSummary() {
  const box = $("grade-summary");
  box.innerHTML = "";
  if (!state.grades || !state.course) return;
  const { summary: s } = state.grades;
  const course = state.course;

  const big = el("div", "grade-big");
  big.append(el("span", "value", s.current === null ? "—" : pct(s.current)), el("span", "label", "current grade"));
  box.appendChild(big);
  if (s.totalWeight > 0) {
    box.appendChild(
      el(
        "div",
        "grade-sub",
        `${pct(s.gradedWeight)} of the course marked · ${pct(s.earned)} of your final grade banked`
      )
    );
  } else {
    box.appendChild(el("div", "grade-sub", "Add your assessments and their weights from the course outline."));
  }

  const targetRow = el("label", "grade-target");
  targetRow.append(document.createTextNode("Aiming for"));
  const target = el("input");
  target.type = "number";
  target.min = "0";
  target.max = "100";
  target.step = "any";
  target.placeholder = "e.g. 80";
  target.value = s.target !== undefined ? String(s.target) : "";
  target.addEventListener("change", async () => {
    const v = target.value.trim();
    try {
      await window.bella.grades.setTarget(course, v === "" ? null : Number(v));
      await loadGrades();
    } catch (err) {
      toast(cleanError(err));
    }
  });
  targetRow.append(target, document.createTextNode("%"));
  box.appendChild(targetRow);

  if (s.target !== undefined && s.totalWeight > 0) {
    let msg: string;
    let cls = "";
    if (s.remainingWeight === 0) {
      const final = s.totalWeight > 0 ? (s.earned / s.totalWeight) * 100 : 0;
      msg = final >= s.target ? `Everything's marked. You made it with ${pct(final)}.` : `Everything's marked. You finished at ${pct(final)}.`;
      cls = final >= s.target ? "good" : "bad";
    } else if (s.neededForTarget === null) {
      msg = "";
    } else if (s.neededForTarget <= 0) {
      msg = `You've already locked in ${pct(s.target)}, even with zeros on the rest.`;
      cls = "good";
    } else if (s.neededForTarget > 100) {
      msg = `You'd need ${pct(s.neededForTarget)} on the remaining ${pct(s.remainingWeight)}, so ${pct(s.target)} is out of reach.`;
      cls = "bad";
    } else {
      msg = `You need an average of ${pct(s.neededForTarget)} on the remaining ${pct(s.remainingWeight)} of the course.`;
    }
    if (msg) box.appendChild(el("div", `grade-needed ${cls}`, msg));
  }
  if (s.totalWeight > 0 && Math.abs(s.totalWeight - 100) > 0.01) {
    box.appendChild(el("div", "grade-warn", `Weights add up to ${pct(s.totalWeight)}, not 100%.`));
  }
}

function assessmentEditor(a: BellaAssessment, course: string) {
  const ed = el("div", "grade-editor");
  const field = (label: string, input: HTMLInputElement) => {
    const l = el("label");
    l.append(document.createTextNode(label), input);
    return l;
  };
  const num = (value: number | undefined, placeholder = "") => {
    const i = el("input");
    i.type = "number";
    i.min = "0";
    i.step = "any";
    i.value = value !== undefined ? String(value) : "";
    i.placeholder = placeholder;
    return i;
  };
  const name = el("input");
  name.type = "text";
  name.value = a.name;
  const weight = num(a.weight, "%");
  const score = num(a.score, "not marked");
  const outOf = num(a.outOf ?? 100);
  const row = el("div", "row");
  row.append(field("Weight %", weight), field("Score", score), field("Out of", outOf));
  const feedback = el("textarea");
  feedback.placeholder = "Feedback from the instructor or TA, or your own notes";
  feedback.value = a.feedback ?? "";

  const actions = el("div", "actions");
  const del = el("button", "text-btn danger", "Delete");
  del.type = "button";
  del.addEventListener("click", async () => {
    if (!del.classList.contains("confirm")) {
      del.classList.add("confirm");
      del.textContent = "Confirm delete";
      return;
    }
    await window.bella.grades.remove(course, a.id);
    state.openAssessment = null;
    await loadGrades();
  });
  const cancel = el("button", "text-btn", "Close");
  cancel.type = "button";
  cancel.addEventListener("click", () => {
    state.openAssessment = null;
    renderGrades();
  });
  const save = el("button", "primary", "Save");
  save.type = "button";
  const err = el("div", "form-error hidden");
  save.addEventListener("click", async () => {
    try {
      await window.bella.grades.update(course, a.id, {
        name: name.value,
        weight: Number(weight.value),
        score: score.value.trim() === "" ? null : Number(score.value),
        outOf: outOf.value.trim() === "" ? null : Number(outOf.value),
        feedback: feedback.value,
      });
      state.openAssessment = null;
      await loadGrades();
    } catch (ex) {
      err.textContent = cleanError(ex);
      err.classList.remove("hidden");
    }
  });
  actions.append(del, cancel, save);
  ed.append(field("Name", name), row, feedback, err, actions);
  ed.addEventListener("click", (e) => e.stopPropagation());
  return ed;
}

function renderGrades() {
  renderGradeSummary();
  const list = $("grade-list");
  list.innerHTML = "";
  if (!state.grades || !state.course) return;
  const course = state.course;
  const items = state.grades.grades.assessments;
  if (items.length === 0) {
    list.appendChild(el("div", "empty", "No assessments yet. Add them from the course outline, with their weights."));
    return;
  }
  for (const a of items) {
    const open = state.openAssessment === a.id;
    const item = el("div", `grade-item${open ? " open" : ""}`);
    const row = el("div", "grade-row");
    const name = el("span", "grade-name", a.name);
    const marked = typeof a.score === "number" && typeof a.outOf === "number";
    row.append(
      name,
      el("span", "grade-weight", `${pct(a.weight)}`),
      el(
        "span",
        `grade-score${marked ? "" : " unmarked"}`,
        marked ? `${a.score}/${a.outOf} (${pct((a.score! / a.outOf!) * 100)})` : "not marked"
      )
    );
    item.appendChild(row);
    if (open) item.appendChild(assessmentEditor(a, course));
    else if (a.feedback) item.appendChild(el("div", "grade-feedback", a.feedback));
    item.addEventListener("click", () => {
      if (state.openAssessment === a.id) return;
      state.openAssessment = a.id;
      renderGrades();
    });
    list.appendChild(item);
  }
}

$<HTMLFormElement>("grade-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.course) return;
  const err = $("grade-error");
  err.classList.add("hidden");
  const nameBox = $<HTMLInputElement>("g-name");
  const weightBox = $<HTMLInputElement>("g-weight");
  const scoreBox = $<HTMLInputElement>("g-score");
  const outOfBox = $<HTMLInputElement>("g-outof");
  const fail = (m: string) => {
    err.textContent = m;
    err.classList.remove("hidden");
  };
  if (!nameBox.value.trim()) return fail("Give it a name.");
  if (weightBox.value.trim() === "") return fail("Add its weight (percent of the final grade).");
  try {
    await window.bella.grades.add(state.course, {
      name: nameBox.value,
      weight: Number(weightBox.value),
      ...(scoreBox.value.trim() !== "" ? { score: Number(scoreBox.value), outOf: Number(outOfBox.value || 100) } : {}),
    });
    nameBox.value = "";
    weightBox.value = "";
    scoreBox.value = "";
    outOfBox.value = "100";
    await loadGrades();
    nameBox.focus();
  } catch (ex) {
    fail(cleanError(ex));
  }
});

// ---------- reading grades from a screenshot ----------

const gradeImport = $<HTMLDivElement>("grade-import");
const readGradesBtn = $<HTMLButtonElement>("read-grades-btn");

function hideGradeImport() {
  gradeImport.classList.add("hidden");
  gradeImport.innerHTML = "";
}

async function readGradesFrom(fileName: string) {
  if (!state.course) return;
  const course = state.course;
  readGradesBtn.disabled = true;
  readGradesBtn.textContent = "Reading screenshot…";
  hideGradeImport();
  try {
    const result = await window.bella.readGrades(course, fileName);
    if (course !== state.course) return;
    renderGradeImport(course, fileName, result);
  } finally {
    readGradesBtn.disabled = false;
    readGradesBtn.textContent = "✦ Read grades from screenshot";
  }
}

onGradesScreenshot = (fileName) => void readGradesFrom(fileName);

readGradesBtn.addEventListener("click", async () => {
  const name = await saveScreenshotToCourse();
  if (name) await readGradesFrom(name);
});

function renderGradeImport(course: string, fileName: string, result: { ok: boolean; rows?: BellaImportRow[]; error?: string }) {
  gradeImport.innerHTML = "";
  gradeImport.classList.remove("hidden");
  const actions = el("div", "suggest-actions");
  const dismiss = el("button", "text-btn", "Dismiss");
  dismiss.addEventListener("click", hideGradeImport);
  actions.appendChild(dismiss);

  if (!result.ok) {
    gradeImport.append(
      el("div", "suggest-error", result.error || "Something went wrong."),
      el("div", "suggest-notes", `The screenshot was saved as ${fileName} in Files.`),
      actions
    );
    return;
  }
  const rows = result.rows ?? [];
  const updates = rows.filter((r) => r.action === "update").length;
  gradeImport.appendChild(
    el(
      "div",
      "suggest-head",
      rows.length
        ? `Found ${rows.length} grade${rows.length === 1 ? "" : "s"}: ${rows.length - updates} new, ${updates} updating ones you have. Uncheck any you don't want.`
        : "Didn't find any grades in that screenshot."
    )
  );

  const numInput = (value: number | undefined, title: string) => {
    const i = el("input");
    i.type = "number";
    i.min = "0";
    i.step = "any";
    i.title = title;
    i.value = value !== undefined ? String(value) : "";
    return i;
  };
  const inputs: { row: BellaImportRow; check: HTMLInputElement; score: HTMLInputElement; outOf: HTMLInputElement; weight: HTMLInputElement }[] = [];
  for (const row of rows) {
    const g = row.grade;
    const line = el("div", "suggest-row");
    const check = el("input");
    check.type = "checkbox";
    check.checked = true;
    const body = el("div", "suggest-body");
    const title = el("div", "hw-title", g.name);
    title.appendChild(el("span", `import-tag ${row.action}`, row.action === "update" ? "update" : "new"));
    body.appendChild(title);
    if (row.action === "update" && row.matchName && row.matchName !== g.name) {
      body.appendChild(el("div", "suggest-notes", `Updates "${row.matchName}"`));
    }
    const nums = el("div", "import-nums");
    const score = numInput(g.score, "Score");
    const outOf = numInput(g.outOf, "Out of");
    const weight = numInput(g.weight, "Weight % of final grade");
    nums.append(score, document.createTextNode("/"), outOf, document.createTextNode("· weight"), weight, document.createTextNode("%"));
    body.appendChild(nums);
    if (g.feedback) body.appendChild(el("div", "suggest-notes", `Feedback: ${g.feedback}`));
    line.append(check, body);
    gradeImport.appendChild(line);
    inputs.push({ row, check, score, outOf, weight });
  }

  if (rows.length) {
    const apply = el("button", "primary", "Apply selected");
    apply.addEventListener("click", async () => {
      const chosen = inputs.filter((i) => i.check.checked);
      let bad = false;
      for (const i of chosen) {
        // New assessments need a weight; existing ones keep theirs if left blank.
        const needsWeight = i.row.action === "add" && i.weight.value.trim() === "";
        i.weight.classList.toggle("missing", needsWeight);
        if (needsWeight) bad = true;
      }
      if (bad || chosen.length === 0) return;
      try {
        for (const i of chosen) {
          const score = i.score.value.trim() === "" ? undefined : Number(i.score.value);
          const outOf = i.outOf.value.trim() === "" ? undefined : Number(i.outOf.value);
          const weight = i.weight.value.trim() === "" ? undefined : Number(i.weight.value);
          const feedback = i.row.grade.feedback;
          if (i.row.action === "update" && i.row.matchId) {
            await window.bella.grades.update(course, i.row.matchId, {
              ...(score !== undefined ? { score, outOf: outOf ?? 100 } : {}),
              ...(weight !== undefined ? { weight } : {}),
              ...(feedback ? { feedback } : {}),
            });
          } else {
            const added = await window.bella.grades.add(course, {
              name: i.row.grade.name,
              weight: weight!,
              ...(score !== undefined ? { score, outOf: outOf ?? 100 } : {}),
            });
            if (feedback) await window.bella.grades.update(course, added.id, { feedback });
          }
        }
        hideGradeImport();
        await loadGrades();
        toast(`Updated ${chosen.length} grade${chosen.length === 1 ? "" : "s"}`);
      } catch (err) {
        toast(cleanError(err));
      }
    });
    actions.appendChild(apply);
  }
  gradeImport.appendChild(actions);
}

// ---------- announcements ----------

function formatPosted(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function announcementCard(a: BellaAnnouncement, course: string, opts: { compact?: boolean } = {}) {
  const card = el("div", `ann-card${a.pinned ? " pinned" : ""}`);
  const head = el("div", "ann-head");
  const title = el("div", "ann-title");
  if (opts.compact) {
    const tag = el("span", "course-tag", course);
    tag.style.background = courseColor(course);
    title.appendChild(tag);
  }
  title.appendChild(document.createTextNode(a.title));
  head.appendChild(title);
  if (!opts.compact) {
    const pin = el("button", "ann-btn", a.pinned ? "Unpin" : "Pin");
    pin.addEventListener("click", async () => {
      await window.bella.announcements.setPinned(course, a.id, !a.pinned);
      await loadAnnouncements();
    });
    const del = el("button", "ann-btn danger", "Delete");
    del.addEventListener("click", async () => {
      await window.bella.announcements.remove(course, a.id);
      await loadAnnouncements();
    });
    head.append(pin, del);
  }
  card.appendChild(head);
  if (a.body) card.appendChild(el("div", "ann-body", a.body));
  card.appendChild(el("div", "ann-meta", `${a.pinned ? "Pinned · " : ""}${formatPosted(a.createdAt)}`));
  return card;
}

function renderAnnouncements() {
  const list = $("ann-list");
  list.innerHTML = "";
  if (!state.course) return;
  if (state.announcements.length === 0) {
    list.appendChild(el("div", "empty", "No announcements yet. Post one above, like a room change or an exam date."));
    return;
  }
  for (const a of state.announcements) list.appendChild(announcementCard(a, state.course));
}

async function loadAnnouncements() {
  if (!state.course) {
    state.announcements = [];
    renderAnnouncements();
    return;
  }
  const course = state.course;
  const items = await window.bella.announcements.list(course);
  if (course !== state.course) return;
  state.announcements = items;
  renderAnnouncements();
}

$<HTMLFormElement>("ann-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.course) return;
  const titleBox = $<HTMLInputElement>("ann-title");
  const bodyBox = $<HTMLTextAreaElement>("ann-body");
  const err = $("ann-error");
  err.classList.add("hidden");
  if (!titleBox.value.trim()) {
    err.textContent = "Give it a title.";
    err.classList.remove("hidden");
    return;
  }
  try {
    await window.bella.announcements.add(state.course, { title: titleBox.value, body: bodyBox.value });
    titleBox.value = "";
    bodyBox.value = "";
    await loadAnnouncements();
  } catch (ex) {
    err.textContent = cleanError(ex);
    err.classList.remove("hidden");
  }
});

// ---------- overview ----------

function formatDuration(seconds: number): string {
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

async function loadOverview() {
  const data = await window.bella.overview();
  if (state.view !== "overview") return;
  renderOverview(data);
}

function renderOverview(data: BellaOverviewCourse[]) {
  const grid = $("overview-grid");
  grid.innerHTML = "";
  if (data.length === 0) {
    grid.appendChild(el("div", "empty", "No courses yet. Click + next to Courses to add one."));
    return;
  }
  const maxDay = Math.max(1, ...data.flatMap((c) => c.study.last7.map((d) => d.seconds)));
  for (const c of data) {
    const color = courseColor(c.course);
    const card = el("div", "ov-card");
    const title = el("div", "ov-title");
    const dot = el("span", "ov-dot");
    dot.style.background = color;
    title.append(dot, document.createTextNode(c.course));
    card.appendChild(title);

    const stats = el("div", "ov-stats");
    const stat = (k: string, v: string, sub: string, subClass = "") => {
      const box = el("div", "ov-stat");
      box.append(el("div", "k", k), el("div", "v", v), el("div", `s ${subClass}`, sub));
      return box;
    };
    const g = c.grade;
    let gradeSub = g.totalWeight > 0 ? `${pct(g.gradedWeight)} marked` : "No assessments yet";
    let gradeClass = "";
    if (g.target !== undefined && g.neededForTarget !== null && g.remainingWeight > 0) {
      if (g.neededForTarget > 100) {
        gradeSub = `${pct(g.target)} target out of reach`;
        gradeClass = "bad";
      } else if (g.neededForTarget > 0) {
        gradeSub = `Need ${pct(g.neededForTarget)} on the rest for ${pct(g.target)}`;
      } else {
        gradeSub = `${pct(g.target)} target locked in`;
      }
    }
    stats.append(
      stat("Grade", g.current === null ? "—" : pct(g.current), gradeSub, gradeClass),
      stat(
        "Study this week",
        formatDuration(c.study.weekSeconds),
        `${formatDuration(c.study.todaySeconds)} today · ${c.study.weekQuestions} question${c.study.weekQuestions === 1 ? "" : "s"}`
      )
    );
    card.appendChild(stats);

    const bars = el("div", "ov-bars");
    for (const d of c.study.last7) {
      const bar = el("div", "ov-bar");
      const fill = el("div", "fill");
      fill.style.height = `${Math.round((d.seconds / maxDay) * 32)}px`;
      fill.style.background = color;
      bar.title = `${formatShortDate(d.date)}: ${formatDuration(d.seconds)}`;
      bar.append(fill, el("div", "d", parseISODate(d.date).toLocaleDateString(undefined, { weekday: "narrow" })));
      bars.appendChild(bar);
    }
    card.appendChild(bars);

    const next = el("div", "ov-next");
    if (c.nextDue) {
      next.append(
        document.createTextNode(`${c.openHomework} open · next: `),
        el("b", undefined, c.nextDue.title),
        document.createTextNode(` · ${describeDue({ ...c.nextDue, done: false })}`)
      );
    } else {
      next.textContent = "No open homework";
    }
    card.appendChild(next);
    card.addEventListener("click", () => void selectCourse(c.course, "grades"));
    grid.appendChild(card);
  }
}

navOverview.addEventListener("click", () => {
  if (!state.busy) showView("overview");
});

// ---------- calendar ----------

async function loadCalendar() {
  [state.allHomework, state.recentAnnouncements] = await Promise.all([
    window.bella.homework.all(),
    window.bella.announcements.recent(),
  ]);
  renderCalendar();
  renderRecentAnnouncements();
}

function renderRecentAnnouncements() {
  const list = $("cal-ann-list");
  list.innerHTML = "";
  $("cal-ann-section").classList.toggle("hidden", state.recentAnnouncements.length === 0);
  for (const a of state.recentAnnouncements) {
    const card = announcementCard(a, a.course!, { compact: true });
    card.addEventListener("click", () => void selectCourse(a.course!, "announcements"));
    list.appendChild(card);
  }
}

function renderCalendar() {
  const month = state.calMonth;
  $("cal-title").textContent = month.toLocaleDateString(undefined, { month: "long", year: "numeric" });

  const byDate = new Map<string, BellaHomework[]>();
  for (const h of state.allHomework) {
    const list = byDate.get(h.dueDate) ?? [];
    list.push(h);
    byDate.set(h.dueDate, list);
  }

  const grid = $("cal-grid");
  grid.innerHTML = "";
  const start = new Date(month.getFullYear(), month.getMonth(), 1 - month.getDay());
  const today = todayISO();
  const MAX_CHIPS = 3;
  for (let i = 0; i < 42; i++) {
    const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const iso = toISODate(day);
    const cell = el("div", "cal-day");
    if (day.getMonth() !== month.getMonth()) cell.classList.add("other");
    if (iso === today) cell.classList.add("today");
    cell.appendChild(el("div", "cal-date", String(day.getDate())));
    const items = byDate.get(iso) ?? [];
    for (const h of items.slice(0, MAX_CHIPS)) {
      const chip = el("div", `cal-chip${h.done ? " done" : ""}`, h.title);
      chip.style.background = courseColor(h.course!);
      chip.title = `${h.course}: ${h.title}\n${describeDue(h)}`;
      chip.addEventListener("click", () => void selectCourse(h.course!, "homework"));
      cell.appendChild(chip);
    }
    if (items.length > MAX_CHIPS) cell.appendChild(el("div", "cal-more", `+${items.length - MAX_CHIPS} more`));
    grid.appendChild(cell);
  }

  const upcoming = $("upcoming-list");
  upcoming.innerHTML = "";
  const open = state.allHomework.filter((h) => !h.done);
  if (open.length === 0) {
    upcoming.appendChild(el("div", "empty", "Nothing coming up. Add homework from a course's Homework tab."));
  }
  for (const h of open) {
    upcoming.appendChild(
      homeworkRow(h, h.course!, { showCourse: true, onOpen: () => void selectCourse(h.course!, "homework") })
    );
  }
}

function shiftMonth(delta: number) {
  state.calMonth = new Date(state.calMonth.getFullYear(), state.calMonth.getMonth() + delta, 1);
  renderCalendar();
}

// ---------- wiring ----------

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const q = questionBox.value.trim();
  if (!q || state.busy) return;
  questionBox.value = "";
  void ask(q);
});

// Enter sends, Shift+Enter makes a new line.
questionBox.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    form.requestSubmit();
  }
});

document.querySelectorAll<HTMLButtonElement>("#course-tabs .tab").forEach((b) => {
  b.addEventListener("click", () => showTab(b.dataset.tab as Tab));
});
navCalendar.addEventListener("click", () => {
  if (!state.busy) showView("calendar");
});
$("cal-prev").addEventListener("click", () => shiftMonth(-1));
$("cal-next").addEventListener("click", () => shiftMonth(1));
$("cal-today").addEventListener("click", () => {
  const now = new Date();
  state.calMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  renderCalendar();
});
$<HTMLButtonElement>("open-folder").addEventListener("click", () => window.bella.openCoursesFolder());

window.bella.onLibraryChanged(async (course) => {
  await loadCourses();
  if (state.view === "calendar") await loadCalendar();
  if (state.course && (course === null || course === state.course)) await loadFiles(true);
  else if (!state.course) renderFiles();
});

// Default the due date to a week from today.
function resetDueDate() {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  hwDate.value = toISODate(d);
}

(async () => {
  resetDueDate();
  $<HTMLDivElement>("courses-root").textContent = await window.bella.getCoursesRoot();
  await loadCourses();
  if (state.courses.length > 0) await selectCourse(state.courses[0]);
  else {
    renderFiles();
    renderChat();
  }
})();

