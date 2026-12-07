// An assignment's page: title, course, due date, done, a description you can
// write (blank until you add something), related course files, and a button to
// ask Bella about it. Opened with the › on any assignment.
import { state } from "./state.js";
import { $, cleanError, courseColor, courseLabel, el, NO_COURSE, toast } from "./ui.js";
import { describeDue } from "./dates.js";
import { showView } from "./views.js";
import { selectCourse } from "./courses.js";
import { selectFile } from "./files.js";
import { questionBox } from "./chat.js";
import { closeDetails } from "./details.js";
import { refreshAfterHomeworkChange } from "./homework.js";

const body = $("assignment-body");

export async function openAssignment(course: string, id: string) {
  if (state.view !== "assignment") state.previousView = state.view;
  state.assignment = { course, id };
  showView("assignment");
  await loadAssignment();
}

async function loadAssignment() {
  const a = state.assignment;
  if (!a || state.view !== "assignment") return;
  const [items, files] = await Promise.all([
    window.bella.homework.list(a.course),
    a.course === NO_COURSE ? Promise.resolve([] as BellaCourseFile[]) : window.bella.listFiles(a.course),
  ]);
  if (state.assignment !== a) return;
  const h = items.find((x) => x.id === a.id);
  if (!h) {
    body.innerHTML = "";
    body.appendChild(el("div", "empty", "This assignment was deleted."));
    return;
  }
  render(h, a.course, files);
}

/**
 * Course files that look like they belong to this assignment: same kind and
 * number ("Lab 3" ↔ "Lab3 handout.pdf", "Assignment 2" ↔ "A2 solutions.pdf"),
 * or several words in common with the title.
 */
export function relatedFiles(title: string, files: string[]): string[] {
  const kinds: Record<string, string> = {
    lab: "lab", labs: "lab", assignment: "assignment", assign: "assignment", a: "assignment", hw: "homework",
    homework: "homework", ps: "problem set", pset: "problem set", project: "project", quiz: "quiz", midterm: "midterm",
    exam: "exam", tutorial: "tutorial", tut: "tutorial", worksheet: "worksheet", week: "week", lecture: "lecture",
  };
  const tag = (text: string) => {
    const out = new Set<string>();
    const t = text.toLowerCase().replace(/problem\s*set/g, "ps");
    for (const m of t.matchAll(/\b([a-z]+)\s*[#-]?\s*0*(\d+)\b/g)) {
      const k = kinds[m[1]];
      if (k) out.add(`${k} ${m[2]}`);
    }
    return out;
  };
  const words = (text: string) =>
    new Set((text.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => !["with", "from", "this", "that", "your", "due", "pdf", "docx", "pptx"].includes(w)));
  const titleTags = tag(title);
  const titleWords = words(title);
  return files.filter((f) => {
    const base = f.split("/").pop() ?? f;
    if ([...tag(base)].some((t) => titleTags.has(t))) return true;
    if (titleTags.size) return false; // a numbered assignment: only match the same number
    let shared = 0;
    for (const w of words(base)) if (titleWords.has(w)) shared++;
    return shared >= 2;
  });
}

function card(title?: string) {
  const c = el("section", "details-section");
  if (title) c.appendChild(el("div", "details-label", title));
  return c;
}

function render(h: BellaHomework, course: string, files: BellaCourseFile[]) {
  body.innerHTML = "";
  $("assignment-heading").textContent = h.title;
  const save = async (patch: Partial<BellaHomework>) => {
    try {
      await window.bella.homework.update(course, h.id, patch);
      await loadAssignment();
    } catch (err) {
      toast(cleanError(err));
    }
  };

  // Title, course, due date and done
  const head = card();
  const title = el("input", "assignment-title");
  title.value = h.title;
  title.placeholder = "Title";
  title.addEventListener("change", () => void save({ title: title.value }));
  const meta = el("div", "assignment-meta");
  const tagEl = el("span", "course-tag", courseLabel(course));
  tagEl.style.background = courseColor(course);
  const done = el("label", "assignment-done");
  const check = el("input");
  check.type = "checkbox";
  check.checked = h.done;
  check.addEventListener("change", () => void save({ done: check.checked }));
  done.append(check, document.createTextNode(" Done"));
  const date = el("input");
  date.type = "date";
  date.value = h.dueDate;
  date.title = "Due date";
  date.addEventListener("change", () => date.value && void save({ dueDate: date.value }));
  const time = el("input");
  time.type = "time";
  time.value = h.dueTime ?? "";
  time.title = "Due time (optional)";
  time.addEventListener("change", () => void save({ dueTime: time.value }));
  meta.append(tagEl, date, time, el("span", "assignment-due", describeDue(h)), done);
  head.append(title, meta);

  // Description: blank until you add something
  const about = card("Details");
  const text = el("textarea", "details-text assignment-description");
  text.rows = 12;
  text.placeholder =
    "Nothing here yet. Paste the assignment instructions, or jot down what it involves: questions to do, requirements, what to hand in…";
  text.value = h.description ?? "";
  text.addEventListener("change", () => void save({ description: text.value }));
  about.appendChild(text);
  if (h.notes) about.appendChild(el("div", "suggest-notes", `Note: ${h.notes}`));

  body.append(head, about);

  if (course !== NO_COURSE) {
    // Related files from the course
    const related = relatedFiles(h.title, files.filter((f) => f.kind !== "unreadable").map((f) => f.name));
    const filesCard = card("Related files");
    if (related.length === 0) {
      filesCard.appendChild(el("div", "details-empty", "No files in this course look related yet."));
    }
    for (const name of related) {
      const b = el("button", "assignment-file", name);
      b.title = "Open this file";
      b.addEventListener("click", async () => {
        try {
          await window.bella.openFile(course, name);
        } catch (err) {
          toast(cleanError(err));
        }
      });
      filesCard.appendChild(b);
    }

    // Ask Bella: opens the course chat pointed at the first related file, with a question ready
    const ask = el("button", "primary assignment-ask", "Ask Bella about this");
    ask.title = "Open the course chat with a question about this assignment ready to send";
    ask.addEventListener("click", async () => {
      await selectCourse(course, state.tab);
      closeDetails();
      if (related[0]) await selectFile(related[0]);
      questionBox.value = `Help me get started on ${h.title}.${h.description ? " Here's what it involves: " + h.description.slice(0, 500) : ""}`;
      questionBox.focus();
    });
    filesCard.appendChild(ask);
    body.appendChild(filesCard);
  }
}

$("assignment-back").addEventListener("click", () => {
  state.assignment = null;
  showView(state.previousView === "assignment" ? "course" : state.previousView);
  void refreshAfterHomeworkChange();
});
