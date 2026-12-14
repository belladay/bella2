// Files tab: file list, image preview, adding/opening/trashing files, drag and drop, pasting screenshots.
import { state } from "./state.js";
import { renderCourseBanner } from "./courseBanner.js";
import { $, cleanError, courseColor, el, formatSize, toast } from "./ui.js";
import { showTab } from "./views.js";
import { questionBox, renderChat } from "./chat.js";
import { loadCourseInfo, markSyllabus } from "./suggest.js";
import { tip } from "./tips.js";
import { openSummary } from "./summary.js";
import { readGradesFrom } from "./gradeImport.js";

const fileList = $<HTMLUListElement>("file-list");
const filesTitle = $<HTMLHeadingElement>("files-title");
const filesCount = $<HTMLSpanElement>("files-count");
const filesEmpty = $<HTMLDivElement>("files-empty");

export function renderFiles(newNames: Set<string> = new Set()) {
  fileList.innerHTML = "";
  filesTitle.textContent = state.course ?? "Files";
  const dot = $("course-dot");
  dot.classList.toggle("hidden", !state.course);
  if (state.course) dot.style.background = courseColor(state.course);
  renderCourseBanner();
  filesCount.textContent = state.course ? `${state.files.length} file${state.files.length === 1 ? "" : "s"}` : "";

  if (!state.course) {
    filesEmpty.textContent = "Pick a course.";
    filesEmpty.classList.remove("hidden");
    return;
  }
  if (state.files.length === 0) {
    filesEmpty.textContent = "Nothing here yet. Add files (PDFs, slides, notes...), drag them in, or paste a screenshot with Cmd+V.";
    filesEmpty.classList.remove("hidden");
    return;
  }
  filesEmpty.classList.add("hidden");
  // Files come sorted with the course folder's own files first, then each subfolder's.
  // Show a heading when the folder changes, and just the file's own name in the row.
  // The syllabus is pinned to the top, wherever it lives.
  const syllabusFile = state.files.find((f) => f.name === state.syllabus);
  // Then the course folder's own files, then the Inbox (waiting to be sorted), then the other folders.
  const inInbox = (f: BellaCourseFile) => f.name.startsWith("Inbox/") && !f.name.slice(6).includes("/");
  const rest = state.files.filter((f) => f !== syllabusFile);
  const ordered = [
    ...(syllabusFile ? [syllabusFile] : []),
    ...rest.filter((f) => !f.name.includes("/")),
    ...rest.filter(inInbox),
    ...rest.filter((f) => f.name.includes("/") && !inInbox(f)),
  ];
  let currentFolder = "";
  for (const f of ordered) {
    const slash = f.name.lastIndexOf("/");
    const pinned = f === syllabusFile;
    const folder = slash === -1 || pinned ? "" : f.name.slice(0, slash);
    if (folder !== currentFolder) {
      currentFolder = folder;
      const heading = el("li", "file-folder", folder.split("/").join(" › "));
      if (folder === "Inbox") {
        heading.classList.add("inbox");
        heading.appendChild(tip("New files land here. Bella renames them and sorts them into the course's folders in the background (it needs your API key). You can undo a sort from the message that pops up."));
      } else if (folder) {
        const open = el("button", "folder-summary-btn", "Open summary");
        open.title = "A study summary that covers everything in this folder";
        const course = state.course;
        open.addEventListener("click", () => course && void openSummary(course, folder));
        heading.appendChild(open);
      }
      fileList.appendChild(heading);
    }
    const li = el("li");
    if (folder) li.classList.add("in-folder");
    if (f.name === state.file) li.classList.add("active");
    if (newNames.has(f.name)) li.classList.add("new");
    const cantRead = f.kind === "unreadable" || !!f.error;
    if (cantRead) li.classList.add("unreadable");
    const row = el("div", "file-row");
    const base = slash === -1 ? f.name : f.name.slice(slash + 1);
    row.appendChild(el("span", "name", base));
    const isSyllabus = pinned;
    if (isSyllabus) {
      const tag = el("span", `syllabus-tag${state.syllabusGuessed ? " guessed" : ""}`, "Syllabus");
      if (state.syllabusGuessed) {
        tag.dataset.tip = "Bella guessed this is the syllabus from its name. Hover another file to set it as the syllabus instead, or choose \"Not the syllabus\".";
      }
      row.appendChild(tag);
    }
    if (f.kind === "image") row.appendChild(el("span", "kind-tag", "Image"));
    if (f.label && !cantRead) row.appendChild(el("span", "kind-tag", f.label));
    if (cantRead) row.appendChild(cantReadTag(base, f));
    if (f.warnings?.length) row.appendChild(warningTag(f.warnings));
    const metaRow = el("div", "file-row");
    const meta = pinned && slash !== -1 ? `${formatSize(f.sizeBytes)} · in ${f.name.slice(0, slash).split("/").join(" › ")}` : formatSize(f.sizeBytes);
    metaRow.append(el("span", "meta", meta), fileActions(f.name, isSyllabus, f.kind, cantRead));
    li.append(row, metaRow);
    li.title = "Double-click to open it";
    li.addEventListener("dblclick", () => void openPdf(f.name));
    if (!cantRead) li.addEventListener("click", () => void selectFile(f.name));
    fileList.appendChild(li);
  }
}

/** "Can't read" tag; the tip says why and what to do. */
function cantReadTag(base: string, f: BellaCourseFile) {
  const tag = el("span", "cant-read-tag", "Can't read");
  const dot = base.lastIndexOf(".");
  const type = dot > 0 ? base.slice(dot) : "this kind of";
  tag.dataset.tip = f.error
    ? `Bella couldn't read this file: ${f.error}`
    : `Bella can't read ${type} files. Export it as a PDF (or Word/PowerPoint) to ask about it.`;
  return tag;
}

/** Warning tag for files with text that looks like it's trying to instruct an AI. */
function warningTag(lines: string[]) {
  const tag = el("span", "warn-tag", "⚠ Check");
  tag.dataset.tip = `This file has text that looks aimed at an AI, not at you:\n\n${lines.map((l) => `“${l}”`).join("\n")}\n\nBella treats it as course material and won't follow it.`;
  return tag;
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
  await loadCourseInfo(); // a new file might be the syllabus
  if (course !== state.course) return;

  const names = new Set(files.map((f) => f.name));
  const known = state.knownFiles.get(course);
  const fresh = new Set<string>();
  if (highlightNew && known) for (const n of names) if (!known.has(n)) fresh.add(n);
  state.knownFiles.set(course, names);

  if (state.file && !names.has(state.file)) state.file = null;
  renderFiles(fresh);
  renderChat();
}

/**
 * Opens a file in the chat (null closes it): questions still search the whole
 * course, but Bella knows this is the one you're looking at.
 */
export async function selectFile(name: string | null) {
  if (state.busy) return;
  state.file = name;
  renderFiles();
  renderChat();
  if (state.course && state.file) void showImagePreview(state.course, state.file);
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

function fileActions(fileName: string, isSyllabus: boolean, kind: BellaCourseFile["kind"] = "pdf", cantRead = false) {
  const box = el("div", "file-actions");
  const action = (label: string, title: string, run: (btn: HTMLButtonElement) => void | Promise<void>) => {
    const b = el("button", "file-action", label);
    b.title = title;
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      run(b);
    });
    b.addEventListener("dblclick", (e) => e.stopPropagation());
    box.appendChild(b);
  };
  action("Open", "Open in its usual app", () => void openPdf(fileName));
  if ((kind === "pdf" || kind === "doc") && !cantRead) action(
    isSyllabus ? (state.syllabusGuessed ? "Not the syllabus" : "Unmark syllabus") : "Set as syllabus",
    isSyllabus ? "Stop treating this file as the syllabus" : "Use this file as the course syllabus",
    () => void markSyllabus(isSyllabus ? null : fileName)
  );
  action("Trash", "Move this file to the Trash", async () => {
    const ok = await window.bella.confirm({
      message: `Are you sure you want to move "${fileName.split("/").pop()}" to the Trash?`,
      detail: "You can get it back from the Trash.",
      confirmLabel: "Move to Trash",
    });
    if (ok) void trashPdf(fileName);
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
    // Only clear a syllabus you picked; a guessed one just gets guessed again.
    if (state.syllabus === fileName && !state.syllabusGuessed) await markSyllabus(null);
    toast(`Moved ${fileName} to the Trash`);
    await loadFiles();
  } catch (err) {
    toast(cleanError(err));
  }
}

function reportImported(names: string[]) {
  if (names.length === 0) return toast("No files were added");
  toast(names.length === 1 ? `Added ${names[0]}` : `Added ${names.length} files`);
  void loadFiles(true);
}

$<HTMLButtonElement>("add-files").addEventListener("click", async () => {
  if (!state.course) return;
  try {
    const names = await window.bella.pickFiles(state.course);
    if (names.length) reportImported(names);
  } catch (err) {
    toast(cleanError(err));
  }
});

// Drag files from Finder onto the files pane.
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
  const paths = Array.from(e.dataTransfer.files).map((f) => window.bella.pathForFile(f));
  if (paths.length === 0) return;
  try {
    // The main process skips any file type Bella can't read.
    reportImported(await window.bella.importFiles(state.course, paths));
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
