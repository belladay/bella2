import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { CACHE_DIR_NAME } from "./cache";
import { listCourses } from "./course";

/**
 * Grades for one course, saved at <course>/.bella/grades.json.
 * Each assessment has a weight (percent of the final grade) and, once marked,
 * a score out of some total. Feedback is free text you paste in.
 */
export interface Assessment {
  id: string;
  name: string;
  weight: number;
  score?: number;
  outOf?: number;
  feedback?: string;
  createdAt: string;
}

export interface CourseGrades {
  /** Final grade you're aiming for, in percent. */
  target?: number;
  assessments: Assessment[];
}

export type NewAssessment = Pick<Assessment, "name" | "weight"> & Partial<Pick<Assessment, "score" | "outOf" | "feedback">>;
export type AssessmentPatch = Partial<Pick<Assessment, "name" | "weight" | "feedback">> & {
  /** null clears the mark. */
  score?: number | null;
  outOf?: number | null;
};

export interface GradeSummary {
  /** Weighted average of marked work, in percent. null until something is marked. */
  current: number | null;
  /** Percent of the final grade already locked in. */
  earned: number;
  gradedWeight: number;
  totalWeight: number;
  remainingWeight: number;
  /** Average needed on the remaining work to reach the target. null without a target or remaining work. */
  neededForTarget: number | null;
  target?: number;
}

function gradesPath(courseDir: string): string {
  return path.join(courseDir, CACHE_DIR_NAME, "grades.json");
}

const isMarked = (a: Assessment) => typeof a.score === "number" && typeof a.outOf === "number" && a.outOf > 0;

export function summarize(grades: CourseGrades): GradeSummary {
  let earned = 0;
  let gradedWeight = 0;
  let totalWeight = 0;
  for (const a of grades.assessments) {
    totalWeight += a.weight;
    if (isMarked(a)) {
      gradedWeight += a.weight;
      earned += (a.weight * a.score!) / a.outOf!;
    }
  }
  const remainingWeight = Math.max(0, totalWeight - gradedWeight);
  const current = gradedWeight > 0 ? (earned / gradedWeight) * 100 : null;
  let neededForTarget: number | null = null;
  if (grades.target !== undefined && remainingWeight > 0 && totalWeight > 0) {
    // Target is a percent of all the weight in the course (normally 100).
    const targetPoints = (grades.target / 100) * totalWeight;
    neededForTarget = ((targetPoints - earned) / remainingWeight) * 100;
  }
  return { current, earned, gradedWeight, totalWeight, remainingWeight, neededForTarget, target: grades.target };
}

export async function loadGrades(courseDir: string): Promise<CourseGrades> {
  try {
    const data = JSON.parse(await fs.readFile(gradesPath(courseDir), "utf8")) as CourseGrades;
    return { ...data, assessments: data.assessments ?? [] };
  } catch {
    return { assessments: [] };
  }
}

async function save(courseDir: string, grades: CourseGrades) {
  const file = gradesPath(courseDir);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(grades, null, 2));
  await fs.rename(tmp, file);
}

function checkNumbers(a: { weight?: number; score?: number | null; outOf?: number | null }) {
  if (a.weight !== undefined && (!Number.isFinite(a.weight) || a.weight < 0 || a.weight > 100)) {
    throw new Error("Weight must be between 0 and 100");
  }
  if (a.score !== undefined && a.score !== null && (!Number.isFinite(a.score) || a.score < 0)) {
    throw new Error("Score can't be negative");
  }
  if (a.outOf !== undefined && a.outOf !== null && (!Number.isFinite(a.outOf) || a.outOf <= 0)) {
    throw new Error("\"Out of\" must be more than 0");
  }
}

export async function addAssessment(courseDir: string, input: NewAssessment): Promise<Assessment> {
  const name = input.name?.trim();
  if (!name) throw new Error("Give the assessment a name");
  checkNumbers(input);
  const a: Assessment = { id: crypto.randomUUID(), name, weight: input.weight, createdAt: new Date().toISOString() };
  if (typeof input.score === "number") {
    a.score = input.score;
    a.outOf = input.outOf ?? 100;
  }
  if (input.feedback?.trim()) a.feedback = input.feedback.trim();
  const grades = await loadGrades(courseDir);
  grades.assessments.push(a);
  await save(courseDir, grades);
  return a;
}

export async function updateAssessment(courseDir: string, id: string, patch: AssessmentPatch): Promise<Assessment> {
  checkNumbers(patch);
  const grades = await loadGrades(courseDir);
  const a = grades.assessments.find((x) => x.id === id);
  if (!a) throw new Error("That assessment no longer exists");
  if (patch.name !== undefined) {
    if (!patch.name.trim()) throw new Error("Give the assessment a name");
    a.name = patch.name.trim();
  }
  if (patch.weight !== undefined) a.weight = patch.weight;
  if (patch.score === null) {
    delete a.score;
    delete a.outOf;
  } else if (patch.score !== undefined) {
    a.score = patch.score;
    a.outOf = patch.outOf ?? a.outOf ?? 100;
  } else if (patch.outOf) {
    a.outOf = patch.outOf;
  }
  if (patch.feedback !== undefined) {
    if (patch.feedback.trim()) a.feedback = patch.feedback.trim();
    else delete a.feedback;
  }
  await save(courseDir, grades);
  return a;
}

export async function deleteAssessment(courseDir: string, id: string): Promise<void> {
  const grades = await loadGrades(courseDir);
  grades.assessments = grades.assessments.filter((a) => a.id !== id);
  await save(courseDir, grades);
}

export async function setTarget(courseDir: string, target: number | null): Promise<void> {
  if (target !== null && (!Number.isFinite(target) || target < 0 || target > 100)) {
    throw new Error("Target must be between 0 and 100");
  }
  const grades = await loadGrades(courseDir);
  if (target === null) delete grades.target;
  else grades.target = target;
  await save(courseDir, grades);
}

/** Grade summary for every course, for the overview page. */
export async function allGradeSummaries(coursesRoot: string): Promise<Record<string, GradeSummary>> {
  const out: Record<string, GradeSummary> = {};
  for (const course of await listCourses(coursesRoot)) {
    out[course] = summarize(await loadGrades(path.join(coursesRoot, course)));
  }
  return out;
}
