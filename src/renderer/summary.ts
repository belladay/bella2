// A folder's study summary: everything in the folder's files, organized by
// topic, with each part citing its file. Opened with "Open summary" on a folder.
import { $, el, linkFiles, openCitedFile, renderMarkdown } from "./ui.js";
import { showView } from "./views.js";

const body = $("summary-body");
const refreshBtn = $<HTMLButtonElement>("summary-refresh");
let current: { course: string; folder: string } | null = null;
let busy = false;

export async function openSummary(course: string, folder: string) {
  current = { course, folder };
  $("summary-heading").textContent = `${folder.split("/").join(" › ")} summary`;
  showView("summary");
  await load(false);
}

async function load(refresh: boolean) {
  const target = current;
  if (!target || busy) return;
  busy = true;
  refreshBtn.disabled = true;
  body.innerHTML = "";
  body.appendChild(
    el("div", "summary-loading", refresh ? "Rewriting the summary from the current files…" : "Reading the folder's files and writing a summary… this can take a minute for big folders.")
  );
  const result = await window.bella.folderSummary(target.course, target.folder, refresh);
  busy = false;
  refreshBtn.disabled = false;
  if (current !== target) return;
  body.innerHTML = "";
  if (!result.ok || !result.summary) {
    body.appendChild(el("div", "msg error", result.error || "Couldn't write the summary."));
    return;
  }
  const meta = el("div", "summary-meta");
  const when = result.at ? new Date(result.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "";
  meta.textContent = `From ${result.fileCount} file${result.fileCount === 1 ? "" : "s"}${when ? ` · written ${when}` : ""}`;
  body.appendChild(meta);
  if (result.stale) {
    const note = el("div", "msg notice", "Files in this folder changed since this summary was written. Press Refresh to bring it up to date.");
    body.appendChild(note);
  }
  const text = el("article", "summary-text");
  const names = (await window.bella.listFiles(target.course)).map((f) => f.name);
  text.innerHTML = linkFiles(renderMarkdown(result.summary), names);
  body.appendChild(text);
}

body.addEventListener("click", (e) => void openCitedFile(e, current?.course ?? null));
refreshBtn.addEventListener("click", () => void load(true));
$("summary-back").addEventListener("click", () => showView("course"));
