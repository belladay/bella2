// Files tab: file list, image preview, adding/opening/trashing files, drag and drop, pasting screenshots.
import { state } from "./state.js";
import { $, cleanError, el, formatSize, toast } from "./ui.js";
import { showTab } from "./views.js";
import { questionBox, renderChat } from "./chat.js";
import { markSyllabus } from "./suggest.js";
import { readGradesFrom } from "./gradeImport.js";

const fileList = $<HTMLUListElement>("file-list");
const filesTitle = $<HTMLHeadingElement>("files-title");
const filesCount = $<HTMLSpanElement>("files-count");
const filesEmpty = $<HTMLDivElement>("files-empty");

export function renderFiles(newNames: Set<string> = new Set()) {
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

export async function loadFiles(highlightNew = false) {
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

export const imagePreview = $("image-preview");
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
export async function saveScreenshotToCourse(png?: Uint8Array): Promise<string | null> {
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
  if (state.tab === "grades") void readGradesFrom(name);
  else {
    showTab("files");
    await selectFile(name);
  }
});
