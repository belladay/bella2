// Date helpers for homework and the calendar. Dates are plain YYYY-MM-DD
// strings in local time, so there are no time zone surprises.

export function toISODate(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function parseISODate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** The Sunday that starts this week, as YYYY-MM-DD (weeks run Sunday to Saturday, like the calendar). */
export function weekStartISO(now = new Date()): string {
  return toISODate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay()));
}

export function todayISO(): string {
  return toISODate(new Date());
}

function daysBetween(fromISO: string, toISO: string): number {
  return Math.round((parseISODate(toISO).getTime() - parseISODate(fromISO).getTime()) / 86_400_000);
}

function formatTime(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function formatShortDate(iso: string): string {
  return parseISODate(iso).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

type DueStatus = "overdue" | "soon" | "later" | "done";

export function dueStatus(h: { dueDate: string; dueTime?: string; done: boolean }, now = new Date()): DueStatus {
  if (h.done) return "done";
  const today = toISODate(now);
  if (h.dueDate < today) return "overdue";
  if (h.dueDate === today && h.dueTime) {
    const [hh, mm] = h.dueTime.split(":").map(Number);
    if (now.getHours() * 60 + now.getMinutes() > hh * 60 + mm) return "overdue";
  }
  return daysBetween(today, h.dueDate) <= 2 ? "soon" : "later";
}

/** e.g. "Tue, Jan 20 · 11:59 PM · in 3 days" */
export function describeDue(h: { dueDate: string; dueTime?: string; done: boolean }): string {
  const parts = [formatShortDate(h.dueDate)];
  if (h.dueTime) parts.push(formatTime(h.dueTime));
  if (!h.done) {
    const diff = daysBetween(todayISO(), h.dueDate);
    if (diff < 0) parts.push(diff === -1 ? "1 day overdue" : `${-diff} days overdue`);
    else if (diff === 0) parts.push(dueStatus(h) === "overdue" ? "overdue" : "due today");
    else if (diff === 1) parts.push("tomorrow");
    else parts.push(`in ${diff} days`);
  }
  return parts.join(" · ");
}
