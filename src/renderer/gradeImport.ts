// Reading grades from a pasted screenshot.
import { state } from "./state.js";
import { $, cleanError, el, toast } from "./ui.js";
import { saveScreenshotToCourse } from "./files.js";
import { loadGrades } from "./grades.js";

const gradeImport = $<HTMLDivElement>("grade-import");
const readGradesBtn = $<HTMLButtonElement>("read-grades-btn");

export function hideGradeImport() {
  gradeImport.classList.add("hidden");
  gradeImport.innerHTML = "";
}

export async function readGradesFrom(fileName: string) {
  if (!state.course) return;
  const course = state.course;
  readGradesBtn.disabled = true;
  readGradesBtn.textContent = "Reading screenshot…";
  hideGradeImport();
  try {
    const result = await window.bella.readGrades(course, fileName);
    if (course !== state.course) return;
    renderGradeImport(course, fileName, result);
  } finally {
    readGradesBtn.disabled = false;
    readGradesBtn.textContent = "✦ Read grades from screenshot";
  }
}

readGradesBtn.addEventListener("click", async () => {
  const name = await saveScreenshotToCourse();
  if (name) await readGradesFrom(name);
});

function renderGradeImport(course: string, fileName: string, result: { ok: boolean; rows?: BellaImportRow[]; error?: string }) {
  gradeImport.innerHTML = "";
  gradeImport.classList.remove("hidden");
  const actions = el("div", "suggest-actions");
  const dismiss = el("button", "text-btn", "Dismiss");
  dismiss.addEventListener("click", hideGradeImport);
  actions.appendChild(dismiss);

  if (!result.ok) {
    gradeImport.append(
      el("div", "suggest-error", result.error || "Something went wrong."),
      el("div", "suggest-notes", `The screenshot was saved as ${fileName} in Files.`),
      actions
    );
    return;
  }
  const rows = result.rows ?? [];
  const updates = rows.filter((r) => r.action === "update").length;
  gradeImport.appendChild(
    el(
      "div",
      "suggest-head",
      rows.length
        ? `Found ${rows.length} grade${rows.length === 1 ? "" : "s"}: ${rows.length - updates} new, ${updates} updating ones you have. Uncheck any you don't want.`
        : "Didn't find any grades in that screenshot."
    )
  );

  const numInput = (value: number | undefined, title: string) => {
    const i = el("input");
    i.type = "number";
    i.min = "0";
    i.step = "any";
    i.title = title;
    i.value = value !== undefined ? String(value) : "";
    return i;
  };
  const inputs: { row: BellaImportRow; check: HTMLInputElement; score: HTMLInputElement; outOf: HTMLInputElement; weight: HTMLInputElement }[] = [];
  for (const row of rows) {
    const g = row.grade;
    const line = el("div", "suggest-row");
    const check = el("input");
    check.type = "checkbox";
    check.checked = true;
    const body = el("div", "suggest-body");
    const title = el("div", "hw-title", g.name);
    title.appendChild(el("span", `import-tag ${row.action}`, row.action === "update" ? "update" : "new"));
    body.appendChild(title);
    if (row.action === "update" && row.matchName && row.matchName !== g.name) {
      body.appendChild(el("div", "suggest-notes", `Updates "${row.matchName}"`));
    }
    const nums = el("div", "import-nums");
    const score = numInput(g.score, "Score");
    const outOf = numInput(g.outOf, "Out of");
    const weight = numInput(g.weight, "Weight % of final grade");
    nums.append(score, document.createTextNode("/"), outOf, document.createTextNode("· weight"), weight, document.createTextNode("%"));
    body.appendChild(nums);
    if (g.feedback) body.appendChild(el("div", "suggest-notes", `Feedback: ${g.feedback}`));
    line.append(check, body);
    gradeImport.appendChild(line);
    inputs.push({ row, check, score, outOf, weight });
  }

  if (rows.length) {
    const apply = el("button", "primary", "Apply selected");
    apply.addEventListener("click", async () => {
      const chosen = inputs.filter((i) => i.check.checked);
      let bad = false;
      for (const i of chosen) {
        // New assessments need a weight; existing ones keep theirs if left blank.
        const needsWeight = i.row.action === "add" && i.weight.value.trim() === "";
        i.weight.classList.toggle("missing", needsWeight);
        if (needsWeight) bad = true;
      }
      if (bad || chosen.length === 0) return;
      try {
        for (const i of chosen) {
          const score = i.score.value.trim() === "" ? undefined : Number(i.score.value);
          const outOf = i.outOf.value.trim() === "" ? undefined : Number(i.outOf.value);
          const weight = i.weight.value.trim() === "" ? undefined : Number(i.weight.value);
          const feedback = i.row.grade.feedback;
          if (i.row.action === "update" && i.row.matchId) {
            await window.bella.grades.update(course, i.row.matchId, {
              ...(score !== undefined ? { score, outOf: outOf ?? 100 } : {}),
              ...(weight !== undefined ? { weight } : {}),
              ...(feedback ? { feedback } : {}),
            });
          } else {
            const added = await window.bella.grades.add(course, {
              name: i.row.grade.name,
              weight: weight!,
              ...(score !== undefined ? { score, outOf: outOf ?? 100 } : {}),
            });
            if (feedback) await window.bella.grades.update(course, added.id, { feedback });
          }
        }
        hideGradeImport();
        await loadGrades();
        toast(`Updated ${chosen.length} grade${chosen.length === 1 ? "" : "s"}`);
      } catch (err) {
        toast(cleanError(err));
      }
    });
    actions.appendChild(apply);
  }
  gradeImport.appendChild(actions);
}
