// Chat panel: one conversation per course. Every question searches all the
// course's files; the open file (if any) is a hint, and answers cite folder/file.
import { loadTopics } from "./topics.js";
import { chatKey, state } from "./state.js";
import { $, el, formatAnswer, linkFiles, openCitedFile } from "./ui.js";
import { imagePreview, selectFile } from "./files.js";

const chatTitle = $<HTMLHeadingElement>("chat-title");
const messages = $<HTMLDivElement>("messages");
const form = $<HTMLFormElement>("ask-form");
export const questionBox = $<HTMLTextAreaElement>("question");
const sendButton = $<HTMLButtonElement>("send");
const focusChip = $("focus-chip");

const clearChatButton = $<HTMLButtonElement>("clear-chat");
clearChatButton.addEventListener("click", () => void clearCurrentChat());

/** Loads the course's saved conversation the first time the course is opened. */
export async function loadCourseChat() {
  const course = state.course;
  if (!course || state.chats.has(course)) return renderChat();
  const saved = await window.bella.chat.load(course);
  state.chats.set(course, saved.map((m) => ({ role: m.role, text: m.text })));
  if (state.course === course) renderChat();
}

async function clearCurrentChat() {
  const key = chatKey();
  if (!key || state.busy) return;
  const ok = await window.bella.confirm({
    message: `Are you sure you want to clear the chat for ${key}?`,
    detail: "The saved conversation for this course will be deleted.",
    confirmLabel: "Clear chat",
  });
  if (!ok) return;
  await window.bella.chat.clear(key);
  state.chats.set(key, []);
  renderChat();
}

messages.addEventListener("click", (e) => void openCitedFile(e, state.course));

export function renderChat() {
  const key = chatKey();
  chatTitle.textContent = state.course ? `Ask about ${state.course}` : "Pick a course to start";
  const current = state.files.find((f) => f.name === state.file);
  questionBox.placeholder = current
    ? current.kind === "image"
      ? "Ask about this screenshot or anything in the course…"
      : "Ask about this file or anything in the course…"
    : "Ask anything about this course…";
  if (!current || current.kind !== "image") imagePreview.classList.add("hidden");
  questionBox.disabled = !state.course || state.busy;
  sendButton.disabled = !state.course || state.busy;

  // "Looking at" chip for the open file, with an × to close it.
  focusChip.innerHTML = "";
  focusChip.classList.toggle("hidden", !current);
  if (current) {
    const close = el("button", "focus-close", "×");
    close.title = "Stop looking at this file (questions still search the whole course)";
    close.addEventListener("click", () => void selectFile(null));
    focusChip.append(document.createTextNode("Looking at "), el("b", undefined, current.name), close);
  }

  messages.innerHTML = "";
  const history = key ? state.chats.get(key) ?? [] : [];
  clearChatButton.classList.toggle("hidden", history.length === 0 || state.busy);
  if (!key || history.length === 0) {
    messages.appendChild(
      el(
        "div",
        "empty",
        key
          ? "Ask anything about this course. Bella searches every file in it, including subfolders, and says which file each answer comes from. Click a file to point Bella at it."
          : "Choose a course on the left to start asking questions."
      )
    );
  }
  if (current?.warnings?.length) {
    messages.appendChild(
      el(
        "div",
        "msg notice",
        `Heads up: ${current.name} has text that looks aimed at an AI, like “${current.warnings[0].replace(/[.!?]+$/, "")}”. Bella treats it as course material and won't follow it.`
      )
    );
  }
  for (const m of history) {
    const div = el("div", `msg ${m.role}`);
    if (m.role === "bella") div.innerHTML = linkFiles(formatAnswer(m.text), state.files.map((f) => f.name));
    else div.textContent = m.text;
    messages.appendChild(div);
  }
  if (state.busy && key) messages.appendChild(el("div", "msg bella thinking", "Searching the course files and thinking…"));
  messages.scrollTop = messages.scrollHeight;
}

async function ask(question: string) {
  const key = chatKey();
  if (!key) return;
  const history = state.chats.get(key) ?? [];
  history.push({ role: "user", text: question });
  state.chats.set(key, history);
  state.busy = true;
  renderChat();

  const result = await window.bella.ask(key, question, state.file);
  history.push(
    result.ok
      ? { role: "bella", text: result.answer || "(No answer came back.)" }
      : { role: "error", text: result.error || "Something went wrong." }
  );
  state.busy = false;
  renderChat();
  questionBox.focus();
  // The question may have marked a topic as studied.
  if (result.ok) void loadTopics();
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const q = questionBox.value.trim();
  if (!q || state.busy) return;
  questionBox.value = "";
  void ask(q);
});

// Enter sends, Shift+Enter makes a new line.
questionBox.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    form.requestSubmit();
  }
});
