// Course details: opened by clicking the course name at the top of a course.
// Colour, a short description and contacts, filled from the syllabus by Bella.
import { state } from "./state.js";
import { $, cleanError, confirmDelete, COURSE_COLORS, courseColor, el, pct, toast } from "./ui.js";
import { describeDue } from "./dates.js";
import { tip } from "./tips.js";
import { renderCourses } from "./courses.js";
import { renderFiles } from "./files.js";

const pane = $("details-pane");
const chatPane = $("chat-pane");
const body = $("details-body");
let details: BellaCourseDetails | null = null;
let filling = false;

export async function openDetails() {
  if (!state.course) return;
  state.showDetails = true;
  pane.classList.remove("hidden");
  chatPane.classList.add("hidden");
  await loadDetails();
}

export function closeDetails() {
  state.showDetails = false;
  pane.classList.add("hidden");
  chatPane.classList.remove("hidden");
}

/** Reloads the panel if it's open (e.g. after Bella filled it from the syllabus). */
export async function loadDetails() {
  if (!state.course || !state.showDetails) return;
  const course = state.course;
  const d = await window.bella.details.load(course);
  if (course !== state.course) return;
  details = d;
  renderDetails();
}

function section(title: string, help?: string) {
  const box = el("section", "details-section");
  const head = el("div", "details-label", title);
  if (help) head.appendChild(tip(help));
  box.appendChild(head);
  return box;
}

function renderDetails() {
  body.innerHTML = "";
  if (!state.course || !details) return;
  const course = state.course;
  $("details-title").textContent = course;
  body.append(overviewSection(), colorSection(course), aboutSection(course), contactsSection(course));
}

/** A glance at the course: grade and what's next. */
function overviewSection() {
  const box = section("Overview");
  const stats = el("div", "details-stats");
  const grade = state.grades?.summary.current;
  const next = state.homework.find((h) => !h.done);
  const stat = (k: string, v: string, s = "") => {
    const b = el("div", "details-stat");
    b.append(el("div", "k", k), el("div", "v", v), ...(s ? [el("div", "s", s)] : []));
    return b;
  };
  stats.append(
    stat("Current grade", grade === null || grade === undefined ? "—" : pct(grade)),
    stat("Next due", next ? next.title : "Nothing due", next ? describeDue(next) : "")
  );
  box.appendChild(stats);
  return box;
}

function colorSection(course: string) {
  const box = section("Colour", "Used for this course in the sidebar, calendar and tags.");
  const row = el("div", "swatches");
  const current = courseColor(course);
  const pick = async (color: string | null) => {
    try {
      details = await window.bella.details.update(course, { color });
      if (color) state.courseColors[course] = color;
      else delete state.courseColors[course];
      renderCourses();
      renderFiles();
      renderDetails();
    } catch (err) {
      toast(cleanError(err));
    }
  };
  for (const c of COURSE_COLORS) {
    const b = el("button", `swatch${c === current ? " active" : ""}`);
    b.style.background = c;
    b.title = c;
    b.addEventListener("click", () => void pick(c));
    row.appendChild(b);
  }
  const custom = el("input", "swatch-custom");
  custom.type = "color";
  custom.value = current;
  custom.title = "Pick any colour";
  custom.addEventListener("change", () => void pick(custom.value));
  row.appendChild(custom);
  if (details?.color) {
    const reset = el("button", "text-btn", "Automatic");
    reset.title = "Go back to the colour Bella picks";
    reset.addEventListener("click", () => void pick(null));
    row.appendChild(reset);
  }
  box.appendChild(row);
  return box;
}

function aboutSection(course: string) {
  const box = section("About", "A short description of the course. Bella fills it from the syllabus unless you write your own.");
  const text = el("textarea", "details-text");
  text.rows = 3;
  text.placeholder = "What this course covers…";
  text.value = details?.description ?? "";
  text.addEventListener("change", async () => {
    try {
      details = await window.bella.details.update(course, { description: text.value });
    } catch (err) {
      toast(cleanError(err));
    }
  });
  box.appendChild(text);
  return box;
}

const FIELDS: { key: keyof BellaContactFields; placeholder: string }[] = [
  { key: "role", placeholder: "Role (Instructor, TA…)" },
  { key: "email", placeholder: "Email" },
  { key: "phone", placeholder: "Phone" },
  { key: "office", placeholder: "Office" },
  { key: "officeHours", placeholder: "Office hours" },
];

function contactsSection(course: string) {
  const box = section("Contacts", "Profs, TAs and anyone else for this course. Bella fills these from the syllabus; ones you add or edit are kept.");
  const bar = el("div", "details-bar");
  bar.appendChild(el("span", "details-status", syllabusStatus()));
  if (details?.syllabus) {
    const fill = el("button", "text-btn", filling ? "Reading the syllabus…" : "Fill from syllabus");
    fill.disabled = filling;
    fill.addEventListener("click", () => void fillFromSyllabus(course));
    bar.appendChild(fill);
  }
  const add = el("button", "text-btn", "+ Add contact");
  add.addEventListener("click", async () => {
    try {
      await window.bella.details.addContact(course, { name: "New contact" });
      await loadDetails();
      body.querySelector<HTMLInputElement>(".contact-card:last-child .contact-name")?.select();
    } catch (err) {
      toast(cleanError(err));
    }
  });
  bar.appendChild(add);
  box.appendChild(bar);

  if (!details?.contacts.length) box.appendChild(el("div", "details-empty", "No contacts yet."));
  for (const c of details?.contacts ?? []) box.appendChild(contactCard(course, c));
  return box;
}

function syllabusStatus(): string {
  if (!details?.syllabus) return "No syllabus yet. Mark one in Files to fill this in automatically.";
  if (details.filledFrom === details.syllabus) return `Filled from ${details.syllabus}`;
  return `Not read from ${details.syllabus} yet`;
}

async function fillFromSyllabus(course: string) {
  filling = true;
  renderDetails();
  const result = await window.bella.details.fill(course);
  filling = false;
  if (!result.ok) toast(result.error || "Couldn't read the syllabus.");
  if (course === state.course) await loadDetails();
}

function contactCard(course: string, c: BellaContact) {
  const card = el("div", "contact-card");
  const head = el("div", "contact-head");
  const name = el("input", "contact-name");
  name.value = c.name;
  name.placeholder = "Name";
  head.appendChild(name);
  if (c.fromSyllabus) head.appendChild(el("span", "kind-tag", "From syllabus"));
  const del = el("button", "contact-delete", "×");
  del.title = "Delete this contact";
  del.addEventListener("click", async () => {
    if (!(await confirmDelete(c.name, "This removes the contact from this course."))) return;
    await window.bella.details.removeContact(course, c.id);
    await loadDetails();
  });
  head.appendChild(del);
  card.appendChild(head);

  const save = async (patch: BellaContactFields) => {
    try {
      await window.bella.details.updateContact(course, c.id, patch);
    } catch (err) {
      toast(cleanError(err));
      await loadDetails();
    }
  };
  name.addEventListener("change", () => void save({ name: name.value }));
  const grid = el("div", "contact-fields");
  for (const f of FIELDS) {
    const input = el("input");
    input.placeholder = f.placeholder;
    input.value = c[f.key] ?? "";
    input.addEventListener("change", () => void save({ [f.key]: input.value }));
    grid.appendChild(input);
  }
  card.appendChild(grid);
  return card;
}

$("course-head").addEventListener("click", () => {
  if (!state.course) return;
  if (state.showDetails) closeDetails();
  else void openDetails();
});
$("details-close").addEventListener("click", closeDetails);
