import test from "node:test";
import assert from "node:assert/strict";
import { parseImportedGrades, planImport, readGradesFromImage } from "../engine/gradeImport";
import { MessagesClient } from "../engine/claude";

test("parses grades and drops bad values", () => {
  const reply = `[
    {"name": "Quiz 1", "score": 11, "outOf": 15, "weight": 15},
    {"name": "Midterm", "score": 34, "outOf": 40, "weight": 25, "feedback": "Review ROC."},
    {"name": "Final", "weight": 50},
    {"name": "Broken", "score": 5, "outOf": 0, "weight": 400},
    {"name": ""}
  ]`;
  assert.deepEqual(parseImportedGrades(reply), [
    { name: "Quiz 1", score: 11, outOf: 15, weight: 15 },
    { name: "Midterm", score: 34, outOf: 40, weight: 25, feedback: "Review ROC." },
    { name: "Final", weight: 50 },
    { name: "Broken" },
  ]);
  assert.throws(() => parseImportedGrades("no grades here"), /Couldn't find/);
});

test("matches existing assessments by name so re-imports update", () => {
  const existing = [{ id: "m", name: "Mid-term", weight: 25, createdAt: "" }];
  const rows = planImport(existing, [{ name: "Midterm" }, { name: "mid term" }, { name: "Quiz 1" }]);
  assert.equal(rows[0].action, "update"); // spacing and dashes don't matter
  assert.equal(rows[1].action, "update");
  assert.equal(rows[1].matchId, "m");
  assert.equal(rows[2].action, "add");
});

test("sends the screenshot to Claude and plans the import", async () => {
  const calls: any[] = [];
  const fake: MessagesClient = {
    messages: {
      async create(params) {
        calls.push(params);
        return { content: [{ type: "text", text: '[{"name":"Quiz 1","score":11,"outOf":15}]' }] };
      },
    },
  };
  const rows = await readGradesFromImage({
    image: { data: "aGk=", mediaType: "image/png" },
    existing: [{ id: "q", name: "quiz 1", weight: 15, createdAt: "" }],
    client: fake,
  });
  assert.deepEqual(rows, [{ grade: { name: "Quiz 1", score: 11, outOf: 15 }, action: "update", matchId: "q", matchName: "quiz 1" }]);
  assert.equal(calls[0].messages[0].content[0].type, "image");
  assert.match(calls[0].system, /ONLY what is visible/);
});
