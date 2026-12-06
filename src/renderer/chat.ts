// Chat panel: asking about the selected file and its saved history.
import { chatKey, state } from "./state.js";
import { $, el, formatAnswer } from "./ui.js";
import { imagePreview } from "./files.js";

const chatTitle = $<HTMLHeadingElement>("chat-title");
const messages = $<HTMLDivElement>("messages");
const form = $<HTMLFormElement>("ask-form");
export const questionBox = $<HTMLTextAreaElement>("question");
const sendButton = $<HTMLButtonElement>("send");

const clearChatButton = $<HTMLButtonElement>("clear-chat");
clearChatButton.addEventListener("click", () => void clearCurrentChat());

async function clearCurrentChat() {
  const key = chatKey();
  if (!key || !state.course || !state.file || state.busy) return;
  await window.bella.chat.clear(state.course, state.file);
  state.chats.set(key, []);
  renderChat();
}

export function renderChat() {
  const key = chatKey();
  chatTitle.textContent = state.file ? `Asking about: ${state.file}` : "Pick a file to start";
  const isImageFile = state.files.find((f) => f.name === state.file)?.kind === "image";
  questionBox.placeholder = isImageFile ? "Ask a question about this screenshot…" : "Ask a question about this file…";
  if (!state.file) imagePreview.classList.add("hidden");
  questionBox.disabled = !state.file || state.busy;
  sendButton.disabled = !state.file || state.busy;
  messages.innerHTML = "";

  const history = key ? state.chats.get(key) ?? [] : [];
  clearChatButton.classList.toggle("hidden", history.length === 0 || state.busy);
  if (!key || history.length === 0) {
    messages.appendChild(
      el(
        "div",
        "empty",
        state.file
          ? "Ask anything about this file. Answers come only from what's in it."
          : "Choose a course on the left, then a PDF. Answers come only from that file."
      )
    );
  }
  for (const m of history) {
    const div = el("div", `msg ${m.role}`);
    if (m.role === "bella") div.innerHTML = formatAnswer(m.text);
    else div.textContent = m.text;
    messages.appendChild(div);
  }
  if (state.busy && key) messages.appendChild(el("div", "msg bella thinking", "Reading the file and thinking…"));
  messages.scrollTop = messages.scrollHeight;
}

async function ask(question: string) {
  const key = chatKey();
  if (!key || !state.course || !state.file) return;
  const history = state.chats.get(key) ?? [];
  history.push({ role: "user", text: question });
  state.chats.set(key, history);
  state.busy = true;
  renderChat();

  const result = await window.bella.ask(state.course, state.file, question);
  history.push(
    result.ok
      ? { role: "bella", text: result.answer || "(No answer came back.)" }
      : { role: "error", text: result.error || "Something went wrong." }
  );
  state.busy = false;
  renderChat();
  questionBox.focus();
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
