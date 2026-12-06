// Renderer script for the Bella 2 window. Talks to the main process only
// through window.bella (see preload.ts).

interface ChatMessage {
  role: "user" | "bella" | "error";
  text: string;
}

const state = {
  courses: [] as string[],
  files: [] as BellaCourseFile[],
  course: null as string | null,
  file: null as string | null,
  busy: false,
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

function renderCourses() {
  courseList.innerHTML = "";
  if (state.courses.length === 0) {
    const li = document.createElement("li");
    li.className = "empty-note";
    li.textContent = "No courses yet. Open the courses folder and add a folder per course.";
    courseList.appendChild(li);
    return;
  }
  for (const course of state.courses) {
    const li = document.createElement("li");
    li.textContent = course;
    li.title = course;
    if (course === state.course) li.classList.add("active");
    li.addEventListener("click", () => selectCourse(course));
    courseList.appendChild(li);
  }
}

function renderFiles(newNames: Set<string> = new Set()) {
  fileList.innerHTML = "";
  filesTitle.textContent = state.course ?? "Files";
  filesCount.textContent = state.course ? `${state.files.length} PDF${state.files.length === 1 ? "" : "s"}` : "";

  if (!state.course) {
    filesEmpty.textContent = "Pick a course.";
    filesEmpty.classList.remove("hidden");
    return;
  }
  if (state.files.length === 0) {
    filesEmpty.textContent = "No PDFs here yet. Drop one into this course's folder and it shows up automatically.";
    filesEmpty.classList.remove("hidden");
    return;
  }
  filesEmpty.classList.add("hidden");
  for (const f of state.files) {
    const li = document.createElement("li");
    if (f.name === state.file) li.classList.add("active");
    if (newNames.has(f.name)) li.classList.add("new");
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = f.name;
    const meta = document.createElement("span");
    meta.className = "meta";
    meta.textContent = formatSize(f.sizeBytes);
    li.append(name, meta);
    li.addEventListener("click", () => selectFile(f.name));
    fileList.appendChild(li);
  }
}

function renderChat() {
  const key = chatKey();
  chatTitle.textContent = state.file ? `Asking about: ${state.file}` : "Pick a file to start";
  questionBox.disabled = !state.file || state.busy;
  sendButton.disabled = !state.file || state.busy;
  messages.innerHTML = "";

  const history = key ? state.chats.get(key) ?? [] : [];
  if (!key || history.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = state.file
      ? "Ask anything about this file. Answers come only from what's in it."
      : "Choose a course on the left, then a PDF. Answers come only from that file.";
    messages.appendChild(empty);
  }
  for (const m of history) {
    const div = document.createElement("div");
    div.className = `msg ${m.role}`;
    if (m.role === "bella") div.innerHTML = formatAnswer(m.text);
    else div.textContent = m.text;
    messages.appendChild(div);
  }
  if (state.busy && key) {
    const div = document.createElement("div");
    div.className = "msg bella thinking";
    div.textContent = "Reading the file and thinking…";
    messages.appendChild(div);
  }
  messages.scrollTop = messages.scrollHeight;
}

async function loadCourses() {
  state.courses = await window.bella.listCourses();
  if (state.course && !state.courses.includes(state.course)) {
    state.course = null;
    state.file = null;
    state.files = [];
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

async function selectCourse(course: string) {
  if (state.busy) return;
  state.course = course;
  state.file = null;
  renderCourses();
  renderChat();
  await loadFiles();
}

function selectFile(name: string) {
  if (state.busy) return;
  state.file = name;
  renderFiles();
  renderChat();
  questionBox.focus();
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

$<HTMLButtonElement>("open-folder").addEventListener("click", () => window.bella.openCoursesFolder());

window.bella.onLibraryChanged(async (course) => {
  await loadCourses();
  if (state.course && (course === null || course === state.course)) await loadFiles(true);
  else if (!state.course) renderFiles();
});

(async () => {
  $<HTMLDivElement>("courses-root").textContent = await window.bella.getCoursesRoot();
  await loadCourses();
  if (state.courses.length > 0) await selectCourse(state.courses[0]);
  else renderFiles();
})();
