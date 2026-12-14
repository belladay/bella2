// Small DOM and formatting helpers used across screens.
import { state } from "./state.js";

export const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Light formatting for answers: **bold** and `code`, everything else as plain text. */
export function formatAnswer(text: string): string {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");
}

/**
 * Turns course file paths that appear in Claude's text, like (Lectures/Week 2.pptx),
 * into buttons that open the file (see openCitedFile). Works on escaped HTML.
 */
export function linkFiles(html: string, names: string[]): string {
  if (names.length === 0) return html;
  const sorted = [...names].sort((a, b) => b.length - a.length);
  const escaped = sorted.map(escapeHtml);
  const re = new RegExp(escaped.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g");
  return html.replace(
    re,
    (m) => `<button class="cite" data-path="${encodeURIComponent(sorted[escaped.indexOf(m)])}" title="Open this file">${m}</button>`
  );
}

/** Click handler for those buttons: opens the cited file in its usual app. */
export async function openCitedFile(e: Event, course: string | null) {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("button.cite");
  if (!btn || !course || !btn.dataset.path) return;
  try {
    await window.bella.openFile(course, decodeURIComponent(btn.dataset.path));
  } catch (err) {
    toast(cleanError(err));
  }
}

/** A small markdown renderer for summaries: headings, bullet and numbered lists, paragraphs, **bold** and `code`. */
export function renderMarkdown(text: string): string {
  const out: string[] = [];
  let list: "ul" | "ol" | null = null;
  const close = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };
  const inline = (s: string) =>
    escapeHtml(s)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^(#{1,4})\s+(.*)$/))) {
      close();
      const level = Math.min(m[1].length + 2, 5);
      out.push(`<h${level}>${inline(m[2])}</h${level}>`);
    } else if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) {
      if (list !== "ul") (close(), out.push("<ul>"), (list = "ul"));
      out.push(`<li>${inline(m[1])}</li>`);
    } else if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) {
      if (list !== "ol") (close(), out.push("<ol>"), (list = "ol"));
      out.push(`<li>${inline(m[1])}</li>`);
    } else if (!line.trim()) {
      close();
    } else {
      close();
      out.push(`<p>${inline(line)}</p>`);
    }
  }
  close();
  return out.join("\n");
}

/** Errors thrown in the main process arrive wrapped; keep just the message. */
export function cleanError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
}

// Muted, softer tones that still read with white text.
export const COURSE_COLORS = ["#5a9479", "#a6735c", "#6584a3", "#8f74a3", "#b08433", "#76925a", "#b26877", "#559393"];
/** Calendar items that don't belong to a course use "" as their course (see NO_COURSE in homework.ts). */
export const NO_COURSE = "";
const NO_COURSE_COLOR = "#9b9585";

/** How a course is named on tags: items with no course show as "Other". */
export function courseLabel(course: string): string {
  return course === NO_COURSE ? "Other" : course;
}

export function courseColor(course: string): string {
  if (course === NO_COURSE) return NO_COURSE_COLOR;
  if (state.courseColors[course]) return state.courseColors[course];
  // Courses get colors in sidebar order so neighbours never match; unknown names fall back to a hash.
  const idx = state.courses.indexOf(course);
  if (idx >= 0) return COURSE_COLORS[idx % COURSE_COLORS.length];
  let h = 0;
  for (const c of course) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COURSE_COLORS[h % COURSE_COLORS.length];
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
/** Asks "Are you sure?" before deleting something. Resolves true if the student confirmed. */
export function confirmDelete(what: string, detail?: string, confirmLabel = "Delete"): Promise<boolean> {
  return window.bella.confirm({ message: `Are you sure you want to delete ${what}?`, ...(detail ? { detail } : {}), confirmLabel });
}

/** A short message at the bottom of the window, optionally with one action button (like Undo). */
// During a focus round toasts are held, and the latest one shows when the round ends or pauses.
let quiet = false;
let held: { message: string; action?: { label: string; run: () => void } } | null = null;

export function setQuiet(on: boolean) {
  quiet = on;
  if (!on && held) {
    const h = held;
    held = null;
    toast(h.message, h.action);
  }
}

export function toast(message: string, action?: { label: string; run: () => void }) {
  if (quiet) {
    held = { message, action };
    return;
  }
  document.querySelector(".toast")?.remove();
  const t = el("div", "toast", message);
  if (action) {
    const b = el("button", "toast-action", action.label);
    b.addEventListener("click", () => {
      t.remove();
      action.run();
    });
    t.appendChild(b);
  }
  document.body.appendChild(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), action ? 8000 : 2800);
}

/** Seconds as "45m" or "1h 20m". */
export function formatDuration(seconds: number): string {
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export const pct = (n: number) => `${(Math.round(n * 10) / 10).toFixed(1)}%`;
