// Focus page: a round timer (time counts as study for the chosen course, even away from the keyboard)
// and flashcards Bella makes from that course's files. Toasts wait until the round ends.
import { state } from "./state.js";
import { $, cleanError, el, setQuiet, toast } from "./ui.js";

const LENGTHS = [15, 25, 50];
const SHORT_BREAK = 5;
const LONG_BREAK = 15;
const ROUNDS_PER_SET = 4;

const timer = {
  mode: "focus" as "focus" | "break",
  minutes: 25,
  endsAt: null as number | null, // set while running
  leftMs: 25 * 60_000, // time left while paused
  rounds: 0, // focus rounds finished since the app opened
  focusedMs: 0,
  course: null as string | null,
};
let ticker: ReturnType<typeof setInterval> | null = null;

const courseSelect = $<HTMLSelectElement>("focus-course");
const topicSelect = $<HTMLSelectElement>("focus-topic");
const startBtn = $<HTMLButtonElement>("focus-start");
const navFocus = $<HTMLLIElement>("nav-focus");

/** Called when the Focus page opens: fills the course and topic pickers. */
export async function loadFocus() {
  const current = courseSelect.value || state.course || state.courses[0] || "";
  courseSelect.innerHTML = "";
  for (const c of state.courses) {
    const o = el("option", undefined, c);
    o.value = c;
    courseSelect.appendChild(o);
  }
  courseSelect.disabled = timer.endsAt !== null && timer.mode === "focus";
  if (state.courses.includes(current)) courseSelect.value = current;
  await loadTopicChoices();
  renderTimer();
  renderDeck();
}

async function loadTopicChoices() {
  const keep = topicSelect.value;
  topicSelect.innerHTML = "";
  const any = el("option", undefined, "Anything in the course");
  any.value = "";
  topicSelect.appendChild(any);
  const course = courseSelect.value;
  if (!course) return;
  const { topics } = await window.bella.topics.load(course);
  for (const t of topics) {
    const o = el("option", undefined, `${t.label}: ${t.title}`);
    o.value = t.title;
    topicSelect.appendChild(o);
  }
  if ([...topicSelect.options].some((o) => o.value === keep)) topicSelect.value = keep;
}

// ---------- timer ----------

const fmt = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
const left = () => (timer.endsAt === null ? timer.leftMs : timer.endsAt - Date.now());
const totalMs = () => timer.minutes * 60_000;

/** The parts that change every tick: clock, ring, status, button and the sidebar countdown. */
function renderClock() {
  const ms = left();
  const running = timer.endsAt !== null;
  $("focus-clock").textContent = fmt(ms);
  const done = 1 - ms / totalMs();
  const ring = $("focus-ring");
  ring.style.background = `conic-gradient(${timer.mode === "focus" ? "var(--mint)" : "var(--gold)"} ${Math.round(done * 360)}deg, rgba(255,255,255,0.08) 0)`;
  ring.classList.toggle("running", running);
  $("focus-status").textContent =
    timer.mode === "break"
      ? running ? "Break. Stretch, drink some water." : "Break time"
      : running ? "Focusing. You've got this." : ms < totalMs() ? "Paused" : "Ready when you are";
  startBtn.textContent = running ? "Pause" : timer.mode === "break" ? "Start break" : ms < totalMs() ? "Resume" : "Start focus";
  navFocus.textContent = running ? `Focus · ${fmt(ms)}` : "Focus";
}

function renderTimer() {
  renderClock();
  const running = timer.endsAt !== null;

  const lengths = $("focus-lengths");
  lengths.innerHTML = "";
  lengths.classList.toggle("hidden", timer.mode === "break");
  for (const m of LENGTHS) {
    const b = el("button", `focus-len${m === timer.minutes && timer.mode === "focus" ? " active" : ""}`, `${m} min`);
    b.disabled = running;
    b.addEventListener("click", () => {
      timer.minutes = m;
      timer.leftMs = totalMs();
      renderTimer();
    });
    lengths.appendChild(b);
  }

  const dots = $("focus-rounds");
  dots.innerHTML = "";
  const inSet = timer.rounds % ROUNDS_PER_SET;
  for (let i = 0; i < ROUNDS_PER_SET; i++) dots.appendChild(el("span", `focus-dot${i < inSet ? " done" : ""}`));
  dots.appendChild(el("span", "focus-dots-label", `${inSet} of ${ROUNDS_PER_SET} rounds · long break after`));

  $("focus-stat-rounds").textContent = String(timer.rounds);
  $("focus-stat-mins").textContent = `${Math.round(timer.focusedMs / 60_000)}m`;
  courseSelect.disabled = running && timer.mode === "focus";
}

function start() {
  if (timer.mode === "focus") {
    timer.course = courseSelect.value || null;
    void window.bella.setFocusCourse(timer.course);
    setQuiet(true);
  }
  timer.endsAt = Date.now() + timer.leftMs;
  ticker = setInterval(tick, 250);
  renderTimer();
}

function pause() {
  if (timer.endsAt === null) return;
  const ms = left();
  if (timer.mode === "focus") timer.focusedMs += timer.leftMs - ms;
  timer.leftMs = ms;
  timer.endsAt = null;
  if (ticker) clearInterval(ticker);
  ticker = null;
  void window.bella.setFocusCourse(null);
  setQuiet(false);
  renderTimer();
}

function tick() {
  if (left() > 0) return renderClock();
  // Round over.
  timer.leftMs = 0;
  pause();
  if (timer.mode === "focus") {
    timer.rounds++;
    void window.bella.progress.award("round");
    const long = timer.rounds % ROUNDS_PER_SET === 0;
    timer.mode = "break";
    timer.minutes = long ? LONG_BREAK : SHORT_BREAK;
    toast(long ? `Set done! Take a ${LONG_BREAK} minute break.` : `Round done! Take a ${SHORT_BREAK} minute break.`);
  } else {
    timer.mode = "focus";
    timer.minutes = 25;
    toast("Break's over. Ready for another round?");
  }
  timer.leftMs = totalMs();
  renderTimer();
}

startBtn.addEventListener("click", () => (timer.endsAt === null ? start() : pause()));
$("focus-reset").addEventListener("click", () => {
  pause();
  timer.mode = "focus";
  if (!LENGTHS.includes(timer.minutes)) timer.minutes = 25;
  timer.leftMs = totalMs();
  renderTimer();
});
courseSelect.addEventListener("change", () => {
  deck = null;
  renderDeck();
  void loadTopicChoices();
});

// ---------- flashcards ----------

interface Deck {
  cards: BellaFlashcard[];
  i: number;
  flipped: boolean;
  known: number;
  missed: BellaFlashcard[];
}
let deck: Deck | null = null;
let knownTotal = 0;
let making = false;

async function makeDeck() {
  const course = courseSelect.value;
  if (!course || making) return;
  making = true;
  renderDeck();
  const result = await window.bella.flashcards(course, topicSelect.value || null);
  making = false;
  if (course !== courseSelect.value) return renderDeck();
  if (result.ok && result.cards) deck = { cards: result.cards, i: 0, flipped: false, known: 0, missed: [] };
  else $("focus-deck-error").textContent = cleanError(result.error ?? "Something went wrong.");
  renderDeck();
}

function answer(knewIt: boolean) {
  if (!deck || deck.i >= deck.cards.length) return;
  const card = deck.cards[deck.i];
  if (knewIt) {
    deck.known++;
    knownTotal++;
    void window.bella.progress.award("card");
  } else deck.missed.push(card);
  deck.i++;
  deck.flipped = false;
  renderDeck();
}

function renderDeck() {
  const area = $("focus-deck");
  area.innerHTML = "";
  $("focus-stat-cards").textContent = String(knownTotal);
  const count = $("focus-deck-count");
  const err = $("focus-deck-error");
  if (deck || making) err.textContent = "";

  if (!courseSelect.value) {
    count.textContent = "";
    area.appendChild(el("div", "focus-empty", "Add a course first, then Bella can make cards from its files."));
    return;
  }
  if (making) {
    count.textContent = "";
    area.appendChild(el("div", "focus-card making", "Making cards from your files…"));
    return;
  }
  if (!deck) {
    count.textContent = "";
    area.appendChild(el("div", "focus-empty", "Warm up with a few cards made from this course's files. Pick a topic above to narrow them down."));
    const make = el("button", "focus-primary", "Make flashcards");
    make.addEventListener("click", () => void makeDeck());
    area.appendChild(make);
    return;
  }
  if (deck.i >= deck.cards.length) {
    count.textContent = "";
    const end = el("div", "focus-card done");
    end.append(el("div", "focus-big", `${deck.known} of ${deck.cards.length}`), el("div", undefined, deck.missed.length ? "Nice. Go again on the ones you missed?" : "You knew every one!"));
    area.appendChild(end);
    const row = el("div", "focus-card-actions");
    if (deck.missed.length) {
      const again = el("button", "focus-again", `Practice ${deck.missed.length} missed`);
      again.addEventListener("click", () => {
        deck = { cards: deck!.missed, i: 0, flipped: false, known: 0, missed: [] };
        renderDeck();
      });
      row.appendChild(again);
    }
    const fresh = el("button", "focus-got", "New deck");
    fresh.addEventListener("click", () => void makeDeck());
    row.appendChild(fresh);
    area.appendChild(row);
    return;
  }

  const card = deck.cards[deck.i];
  count.textContent = `${deck.i + 1} / ${deck.cards.length}`;
  const face = el("button", `focus-card${deck.flipped ? " flipped" : ""}`);
  face.setAttribute("aria-label", deck.flipped ? "Show the question" : "Show the answer");
  face.appendChild(el("div", "focus-card-text", deck.flipped ? card.a : card.q));
  if (deck.flipped && card.source) face.appendChild(el("div", "focus-card-source", card.source));
  if (!deck.flipped) face.appendChild(el("div", "focus-card-hint", "Click or press Space to flip"));
  face.addEventListener("click", () => {
    deck!.flipped = !deck!.flipped;
    renderDeck();
  });
  area.appendChild(face);
  const row = el("div", "focus-card-actions");
  const again = el("button", "focus-again", "Again");
  again.title = "Press 1";
  again.addEventListener("click", () => answer(false));
  const got = el("button", "focus-got", "Got it");
  got.title = "Press 2";
  got.addEventListener("click", () => answer(true));
  row.append(again, got);
  area.appendChild(row);
}

// Space flips, 1 = again, 2 = got it (only on the Focus page, and not while choosing from a list).
document.addEventListener("keydown", (e) => {
  if (state.view !== "focus" || !deck || deck.i >= deck.cards.length) return;
  const tag = (e.target as HTMLElement).tagName;
  if (tag === "SELECT" || tag === "INPUT" || tag === "TEXTAREA") return;
  if (e.key === " ") {
    e.preventDefault();
    deck.flipped = !deck.flipped;
    renderDeck();
  } else if (e.key === "1") answer(false);
  else if (e.key === "2") answer(true);
});
