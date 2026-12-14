import test from "node:test";
import assert from "node:assert/strict";
import { makeFlashcards, parseFlashcards } from "../engine/flashcards";
import { MessagesClient } from "../engine/claude";

test("parses cards, drops junk and unknown sources", () => {
  const cards = parseFlashcards(
    '[{"q":" What is osmosis? ","a":"Water moving across a membrane.","source":"Lectures/W3.pptx"},{"q":"No answer"},{"q":"Q2","a":"A2","source":"made-up.pdf"}]',
    ["Lectures/W3.pptx"]
  );
  assert.deepEqual(cards, [
    { q: "What is osmosis?", a: "Water moving across a membrane.", source: "Lectures/W3.pptx" },
    { q: "Q2", a: "A2" },
  ]);
  assert.throws(() => parseFlashcards("[]", []), /Couldn't make/);
  assert.throws(() => parseFlashcards("nope", []), /Couldn't make/);
});

test("sends the course files and the topic", async () => {
  let sent = "";
  const client: MessagesClient = {
    messages: {
      create: async (p) => {
        sent = p.messages[0].content as string;
        return { content: [{ type: "text", text: '[{"q":"Q","a":"A","source":"Notes.txt"}]' }] };
      },
    },
  };
  const cards = await makeFlashcards({ courseName: "HKR 2311", docs: [{ fileName: "Notes.txt", text: "Osmosis is..." }], topic: "Membrane transport", client });
  assert.match(sent, /<document name="Notes.txt">/);
  assert.match(sent, /topic: Membrane transport/);
  assert.equal(cards[0].source, "Notes.txt");
  await assert.rejects(makeFlashcards({ courseName: "X", docs: [], client }), /no readable text/);
});
