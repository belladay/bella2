import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import {
  applySyllabusTopics,
  fillTopicsFromSyllabus,
  getTopics,
  isStudied,
  markTopicsFromQuestion,
  parseSyllabusTopics,
  readSyllabusTopics,
  setTopicStudied,
  topicsInQuestion,
} from "../engine/topics";
import { MessagesClient } from "../engine/claude";

const tempCourse = () => fs.mkdtemp(path.join(os.tmpdir(), "bella-topics-"));

test("parses the topic list and skips junk", () => {
  const found = parseSyllabusTopics('Sure: [{"label":"Week 1","title":" Cells "},{"title":"Tissues"},{"label":"Week 3"},"x"]');
  assert.deepEqual(found, [
    { label: "Week 1", title: "Cells" },
    { label: "Topic 2", title: "Tissues" },
  ]);
  assert.deepEqual(parseSyllabusTopics("[]"), []);
  assert.throws(() => parseSyllabusTopics("no schedule here"), /Couldn't read/);
});

test("reads topics from the syllabus with Claude", async () => {
  let sent = "";
  const client: MessagesClient = {
    messages: {
      create: async (p) => {
        sent = p.messages[0].content as string;
        return { content: [{ type: "text", text: '[{"label":"Week 1","title":"Cells and organelles"}]' }] };
      },
    },
  };
  const found = await readSyllabusTopics({ syllabusName: "Admin/Outline.pdf", text: "Week 1: cells", client });
  assert.match(sent, /<document name="Admin\/Outline.pdf">/);
  assert.deepEqual(found, [{ label: "Week 1", title: "Cells and organelles" }]);
});

test("matches questions to topics by their key words", () => {
  const topics = [
    { id: "a", label: "Week 1", title: "Cells and organelles" },
    { id: "b", label: "Week 6", title: "Muscles" },
    { id: "c", label: "Week 7", title: "Introduction to the nervous system" },
  ];
  assert.deepEqual(topicsInQuestion(topics, "what do organelles do?").map((t) => t.id), ["a"]);
  assert.deepEqual(topicsInQuestion(topics, "explain muscular contraction").map((t) => t.id), ["b"]);
  assert.deepEqual(topicsInQuestion(topics, "is the intro on the exam?"), []);
  assert.deepEqual(topicsInQuestion(topics, "how do nerves work in the nervous system").map((t) => t.id), ["c"]);
});

test("chat marks, ticks and refreshes keep your progress", async () => {
  const dir = await tempCourse();
  assert.deepEqual(await getTopics(dir), { topics: [] });
  let saved = await applySyllabusTopics(dir, "Outline.pdf", [
    { label: "Week 1", title: "Cells" },
    { label: "Week 2", title: "Tissues" },
  ]);
  const [cells, tissues] = saved.topics;
  assert.equal(await markTopicsFromQuestion(dir, "what are cells made of?"), 1);
  assert.equal(await markTopicsFromQuestion(dir, "cells again"), 0);
  await setTopicStudied(dir, tissues.id, true);
  saved = await getTopics(dir);
  assert.deepEqual(saved.topics.map(isStudied), [true, true]);

  // Unticking wins over the chat mark; null goes back to automatic.
  await setTopicStudied(dir, cells.id, false);
  assert.equal(isStudied((await getTopics(dir)).topics[0]), false);
  await setTopicStudied(dir, cells.id, null);
  assert.equal(isStudied((await getTopics(dir)).topics[0]), true);

  // A refresh keeps progress for topics with the same title.
  saved = await applySyllabusTopics(dir, "Outline v2.pdf", [
    { label: "Week 1", title: "cells" },
    { label: "Week 2", title: "Skin" },
  ]);
  assert.equal(saved.filledFrom, "Outline v2.pdf");
  assert.equal(saved.topics[0].id, cells.id);
  assert.deepEqual(saved.topics.map(isStudied), [true, false]);
  await assert.rejects(setTopicStudied(dir, "nope", true), /no longer exists/);
});

test("fills topics from the course's syllabus, and says what to do without one", async () => {
  const dir = await tempCourse();
  await assert.rejects(fillTopicsFromSyllabus(dir), /Mark a syllabus/);
  await fs.writeFile(path.join(dir, "Syllabus.txt"), "Week 1: Cells. Week 2: Tissues.");
  let sent = "";
  const client: MessagesClient = {
    messages: {
      create: async (p) => {
        sent = p.messages[0].content as string;
        return { content: [{ type: "text", text: '[{"label":"Week 1","title":"Cells"},{"label":"Week 2","title":"Tissues"}]' }] };
      },
    },
  };
  const saved = await fillTopicsFromSyllabus(dir, client);
  assert.match(sent, /<document name="Syllabus.txt">\nWeek 1: Cells/);
  assert.equal(saved.filledFrom, "Syllabus.txt");
  assert.deepEqual(saved.topics.map((t) => t.title), ["Cells", "Tissues"]);
});
