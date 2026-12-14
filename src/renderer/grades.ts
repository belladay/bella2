// Grades tab: summary, target, assessment list and editor.
import { state } from "./state.js";
import { renderCourseBanner } from "./courseBanner.js";
import { $, cleanError, confirmDelete, el, pct, toast } from "./ui.js";
import { tip } from "./tips.js";

export async function loadGrades() {
  if (!state.course) return;
  const course = state.course;
  const data = await window.bella.grades.load(course);
  if (course !== state.course) return;
  state.grades = data;
  renderGrades();
}

function renderGradeSummary() {
  const box = $("grade-summary");
  box.innerHTML = "";
  if (!state.grades || !state.course) return;
  const { summary: s } = state.grades;
  const course = state.course;

  // Two numbers side by side: where you are now, and what you need on the rest.
  // The explanations live in the "?" tips so the card stays light.
  const stats = el("div", "grade-stats");
  stats.append(
    gradeStat(
      "Current grade",
      s.current === null ? "—" : pct(s.current),
      s.totalWeight > 0
        ? `${pct(s.gradedWeight)} of the course is marked so far. ${pct(s.earned)} of your final grade is already banked.`
        : "Add your assessments and their weights from the course outline."
    ),
    neededStat(s)
  );
  box.appendChild(stats);

  const targetRow = el("label", "grade-target");
  targetRow.append(document.createTextNode("Aiming for"));
  const target = el("input");
  target.type = "number";
  target.min = "0";
  target.max = "100";
  target.step = "any";
  target.placeholder = "e.g. 80";
  target.value = s.target !== undefined ? String(s.target) : "";
  target.addEventListener("change", async () => {
    const v = target.value.trim();
    try {
      await window.bella.grades.setTarget(course, v === "" ? null : Number(v));
      await loadGrades();
    } catch (err) {
      toast(cleanError(err));
    }
  });
  targetRow.append(target, document.createTextNode("%"));
  box.appendChild(targetRow);

  if (s.totalWeight > 0 && Math.abs(s.totalWeight - 100) > 0.01) {
    const warn = el("div", "grade-warn", `Weights total ${pct(s.totalWeight)} `);
    warn.appendChild(tip("Assessment weights should add up to 100%. Check the course outline."));
    box.appendChild(warn);
  }
}

/** One number in the grade summary: small label with a tip, then the value. */
function gradeStat(label: string, value: string, help: string, cls = "") {
  const box = el("div", "grade-stat");
  const k = el("div", "k", label);
  k.appendChild(tip(help));
  box.append(k, el("div", `v ${cls}`.trim(), value));
  return box;
}

/** "Needed": the average needed on what's left to hit the target. */
function neededStat(s: BellaGradeSummary) {
  const label = "Needed";
  if (s.target === undefined || s.totalWeight === 0) {
    return gradeStat(label, "—", "Set what you're aiming for below to see the average you need on the rest.", "muted");
  }
  if (s.remainingWeight === 0) {
    const final = (s.earned / s.totalWeight) * 100;
    const made = final >= s.target;
    return gradeStat(
      "Final",
      made ? "Made it" : "Missed",
      `Everything's marked. You finished at ${pct(final)} against a ${pct(s.target)} target.`,
      made ? "good" : "bad"
    );
  }
  if (s.neededForTarget === null) return gradeStat(label, "—", "Not enough information yet.", "muted");
  if (s.neededForTarget <= 0) {
    return gradeStat(label, "Locked in", `You've already secured ${pct(s.target)}, even with zeros on the rest.`, "good");
  }
  if (s.neededForTarget > 100) {
    return gradeStat(
      label,
      pct(s.neededForTarget),
      `You'd need ${pct(s.neededForTarget)} on the remaining ${pct(s.remainingWeight)}, so ${pct(s.target)} is out of reach.`,
      "bad"
    );
  }
  return gradeStat(
    label,
    pct(s.neededForTarget),
    `The average you need on the remaining ${pct(s.remainingWeight)} of the course to finish at ${pct(s.target)}.`
  );
}

function assessmentEditor(a: BellaAssessment, course: string) {
  const ed = el("div", "grade-editor");
  const field = (label: string, input: HTMLInputElement) => {
    const l = el("label");
    l.append(document.createTextNode(label), input);
    return l;
  };
  const num = (value: number | undefined, placeholder = "") => {
    const i = el("input");
    i.type = "number";
    i.min = "0";
    i.step = "any";
    i.value = value !== undefined ? String(value) : "";
    i.placeholder = placeholder;
    return i;
  };
  const name = el("input");
  name.type = "text";
  name.value = a.name;
  const weight = num(a.weight, "%");
  const score = num(a.score, "not marked");
  const outOf = num(a.outOf ?? 100);
  const row = el("div", "row");
  row.append(field("Weight %", weight), field("Score", score), field("Out of", outOf));
  const feedback = el("textarea");
  feedback.placeholder = "Feedback from the instructor or TA, or your own notes";
  feedback.value = a.feedback ?? "";

  const actions = el("div", "actions");
  const del = el("button", "text-btn danger", "Delete");
  del.type = "button";
  del.addEventListener("click", async () => {
    if (!(await confirmDelete(`"${a.name}"`, "Its mark, weight and feedback will be removed."))) return;
    await window.bella.grades.remove(course, a.id);
    state.openAssessment = null;
    await loadGrades();
  });
  const cancel = el("button", "text-btn", "Close");
  cancel.type = "button";
  cancel.addEventListener("click", () => {
    state.openAssessment = null;
    renderGrades();
  });
  const save = el("button", "primary", "Save");
  save.type = "button";
  const err = el("div", "form-error hidden");
  save.addEventListener("click", async () => {
    try {
      await window.bella.grades.update(course, a.id, {
        name: name.value,
        weight: Number(weight.value),
        score: score.value.trim() === "" ? null : Number(score.value),
        outOf: outOf.value.trim() === "" ? null : Number(outOf.value),
        feedback: feedback.value,
      });
      state.openAssessment = null;
      await loadGrades();
    } catch (ex) {
      err.textContent = cleanError(ex);
      err.classList.remove("hidden");
    }
  });
  actions.append(del, cancel, save);
  ed.append(field("Name", name), row, feedback, err, actions);
  ed.addEventListener("click", (e) => e.stopPropagation());
  return ed;
}

function renderGrades() {
  renderCourseBanner();
  renderGradeSummary();
  const list = $("grade-list");
  list.innerHTML = "";
  if (!state.grades || !state.course) return;
  const course = state.course;
  const items = state.grades.grades.assessments;
  if (items.length === 0) {
    list.appendChild(el("div", "empty", "No assessments yet. Add them from the course outline, with their weights."));
    return;
  }
  for (const a of items) {
    const open = state.openAssessment === a.id;
    const item = el("div", `grade-item${open ? " open" : ""}`);
    const row = el("div", "grade-row");
    const name = el("span", "grade-name", a.name);
    const marked = typeof a.score === "number" && typeof a.outOf === "number";
    row.append(
      name,
      el("span", "grade-weight", `${pct(a.weight)}`),
      el(
        "span",
        `grade-score${marked ? "" : " unmarked"}`,
        marked ? `${a.score}/${a.outOf} (${pct((a.score! / a.outOf!) * 100)})` : "not marked"
      )
    );
    item.appendChild(row);
    if (open) item.appendChild(assessmentEditor(a, course));
    else if (a.feedback) item.appendChild(el("div", "grade-feedback", a.feedback));
    item.addEventListener("click", () => {
      if (state.openAssessment === a.id) return;
      state.openAssessment = a.id;
      renderGrades();
    });
    list.appendChild(item);
  }
}

$<HTMLFormElement>("grade-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!state.course) return;
  const err = $("grade-error");
  err.classList.add("hidden");
  const nameBox = $<HTMLInputElement>("g-name");
  const weightBox = $<HTMLInputElement>("g-weight");
  const scoreBox = $<HTMLInputElement>("g-score");
  const outOfBox = $<HTMLInputElement>("g-outof");
  const fail = (m: string) => {
    err.textContent = m;
    err.classList.remove("hidden");
  };
  if (!nameBox.value.trim()) return fail("Give it a name.");
  if (weightBox.value.trim() === "") return fail("Add its weight (percent of the final grade).");
  try {
    await window.bella.grades.add(state.course, {
      name: nameBox.value,
      weight: Number(weightBox.value),
      ...(scoreBox.value.trim() !== "" ? { score: Number(scoreBox.value), outOf: Number(outOfBox.value || 100) } : {}),
    });
    nameBox.value = "";
    weightBox.value = "";
    scoreBox.value = "";
    outOfBox.value = "100";
    await loadGrades();
    nameBox.focus();
  } catch (ex) {
    fail(cleanError(ex));
  }
});
