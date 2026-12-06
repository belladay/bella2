// Settings page (API key, courses folder) and the first-launch setup screen.
import { $, cleanError, toast } from "./ui.js";

/** Describes where the key came from, for the status line under the label. */
function keyText(s: BellaKeyStatus): string {
  if (s.source === "saved") return `Saved key ending ${s.hint}.`;
  if (s.source === "env") return `Using the key from your .env file (${s.hint}). Save one here to use it instead.`;
  return "No key yet. Paste one below to start asking questions.";
}

/**
 * Wires a key form (input + Save) to the main process. Used by both the
 * Settings page and the setup screen. `onSaved` gets the new status.
 */
function keyForm(prefix: string, onSaved: (s: BellaKeyStatus) => void) {
  const form = $<HTMLFormElement>(`${prefix}-form`);
  const input = $<HTMLInputElement>(`${prefix}-input`);
  const error = $(`${prefix}-error`);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    error.classList.add("hidden");
    try {
      onSaved(await window.bella.settings.saveKey(input.value));
      input.value = "";
    } catch (err) {
      error.textContent = cleanError(err);
      error.classList.remove("hidden");
    }
  });
  return { input, error };
}

function showKeyStatus(el: HTMLElement, s: BellaKeyStatus) {
  el.textContent = keyText(s);
  el.classList.toggle("missing", !s.source);
}

/** Opens the folder picker and updates the sidebar path. Returns the new folder or null. */
async function chooseFolder(): Promise<string | null> {
  try {
    const dir = await window.bella.settings.chooseCoursesDir();
    if (dir) $("courses-root").textContent = dir;
    return dir;
  } catch (err) {
    toast(cleanError(err));
    return null;
  }
}

// ---------- Settings page ----------

const keyStatusEl = $("key-status");
const remove = $<HTMLButtonElement>("key-remove");
const page = keyForm("key", renderKey);

function renderKey(s: BellaKeyStatus) {
  showKeyStatus(keyStatusEl, s);
  remove.classList.toggle("hidden", s.source !== "saved");
  remove.classList.remove("confirm");
  remove.textContent = "Remove saved key";
}

export async function loadSettings() {
  page.error.classList.add("hidden");
  const s = await window.bella.settings.status();
  renderKey(s.key);
  $("settings-folder").textContent = s.coursesRoot;
  page.input.focus();
}

// Two clicks to remove: the first turns the button into "Confirm".
remove.addEventListener("click", async () => {
  if (!remove.classList.contains("confirm")) {
    remove.classList.add("confirm");
    remove.textContent = "Confirm remove";
    return;
  }
  renderKey(await window.bella.settings.saveKey(null));
});

$("settings-folder-btn").addEventListener("click", async () => {
  const dir = await chooseFolder();
  if (dir) $("settings-folder").textContent = dir;
});

// ---------- First-launch setup ----------

const setup = $("setup");
const setupStatus = $("setup-key-status");
const setupDone = $<HTMLButtonElement>("setup-done");
const setupForm = keyForm("setup-key", (s) => {
  showKeyStatus(setupStatus, s);
  setupDone.disabled = !s.source;
});

/**
 * Shows the setup screen if this is the first launch, and resolves once the
 * user has a key and clicks Get started. Resolves right away otherwise.
 */
export async function runSetupIfNeeded(): Promise<void> {
  const s = await window.bella.settings.status();
  if (s.setupDone) return;
  showKeyStatus(setupStatus, s.key);
  setupDone.disabled = !s.key.source;
  $("setup-folder").textContent = s.coursesRoot;
  setup.classList.remove("hidden");
  setupForm.input.focus();
  await new Promise<void>((resolve) => {
    setupDone.addEventListener("click", async () => {
      await window.bella.settings.finishSetup();
      setup.classList.add("hidden");
      resolve();
    }, { once: true });
  });
}

$("setup-folder-btn").addEventListener("click", async () => {
  const dir = await chooseFolder();
  if (dir) $("setup-folder").textContent = dir;
});
