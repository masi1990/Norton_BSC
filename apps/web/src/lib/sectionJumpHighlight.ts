export const SECTION_JUMP_HIGHLIGHT_CLASS = "section-jump-highlight";

const HIGHLIGHT_DURATION_MS = 5000;

/** Pulse border on a jump-nav target for ~5 seconds (CSS animation). */
export function highlightJumpTarget(id: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove(SECTION_JUMP_HIGHLIGHT_CLASS);
  // Force reflow so re-adding restarts animation
  void el.offsetWidth;
  el.classList.add(SECTION_JUMP_HIGHLIGHT_CLASS);
  window.setTimeout(() => {
    el.classList.remove(SECTION_JUMP_HIGHLIGHT_CLASS);
  }, HIGHLIGHT_DURATION_MS);
}
