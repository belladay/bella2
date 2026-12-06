// Hover tips: hovering any element with a data-tip attribute shows its text in a
// small floating box. One fixed-position box is reused so tips never get cut off
// by a scrolling pane.

const box = document.createElement("div");
box.className = "tip-box hidden";
document.body.appendChild(box);

const GAP = 6;
const MARGIN = 8;

function show(target: HTMLElement) {
  box.textContent = target.dataset.tip ?? "";
  box.classList.remove("hidden");
  const r = target.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  const left = Math.max(MARGIN, Math.min(r.left + r.width / 2 - b.width / 2, window.innerWidth - b.width - MARGIN));
  // Below the target, or above it if there's no room at the bottom.
  const below = r.bottom + GAP;
  const top = below + b.height > window.innerHeight - MARGIN ? r.top - b.height - GAP : below;
  box.style.left = `${left}px`;
  box.style.top = `${top}px`;
}

function hide() {
  box.classList.add("hidden");
}

document.addEventListener("mouseover", (e) => {
  const target = (e.target as HTMLElement).closest<HTMLElement>("[data-tip]");
  if (target) show(target);
});
document.addEventListener("mouseout", (e) => {
  const from = (e.target as HTMLElement).closest("[data-tip]");
  const to = (e.relatedTarget as HTMLElement | null)?.closest("[data-tip]");
  if (from && from !== to) hide();
});
document.addEventListener("scroll", hide, true);

/** A small "?" mark that shows `text` on hover. */
export function tip(text: string): HTMLSpanElement {
  const mark = document.createElement("span");
  mark.className = "tip";
  mark.dataset.tip = text;
  mark.textContent = "?";
  return mark;
}
