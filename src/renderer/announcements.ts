// Announcements tab and announcement cards.
import { state } from "./state.js";
import { $, cleanError, confirmDelete, courseColor, el } from "./ui.js";

function formatPosted(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function announcementCard(a: BellaAnnouncement, course: string, opts: { compact?: boolean } = {}) {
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
      if (!(await confirmDelete(`the announcement "${a.title}"`))) return;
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

export async function loadAnnouncements() {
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
