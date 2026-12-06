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

/** Errors thrown in the main process arrive wrapped; keep just the message. */
export function cleanError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
}

const COURSE_COLORS = ["#3f7d63", "#8a5a44", "#4a6a8a", "#7a5c8e", "#9a6a12", "#5f7a3a", "#a04f5f", "#3d7a7a"];
export function courseColor(course: string): string {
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
export function toast(message: string) {
  document.querySelector(".toast")?.remove();
  const t = el("div", "toast", message);
  document.body.appendChild(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 2800);
}

export const pct = (n: number) => `${(Math.round(n * 10) / 10).toFixed(1)}%`;
