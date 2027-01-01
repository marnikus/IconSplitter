// pagerest.ts — is the page at rest? (2026-12-27) Work nobody waits for is done while the mouse, the wheel and the keyboard
// are still, so it is never felt; a page nobody looks at always rests. Listens only while somebody wants to know.
// A short piece of work the user does wait for needs only free hands (2027-01-01): the mouse may move, but no button is held
// (a line is being drawn) and nothing was pressed a moment ago.
const SIGNS = ["pointermove", "pointerdown", "pointerup", "pointercancel", "wheel", "keydown"] as const;

export interface PageRest { resting(restMs: number): boolean; handsFree(ms: number): boolean; end(): void }

export function watchPageRest(): PageRest {
  let last = -Infinity, pressed = -Infinity, held = false;
  const used = (e: Event) => {
    last = performance.now();
    if (e.type.startsWith("pointer")) held = (e as PointerEvent).buttons > 0; // a release outside the window is seen at the next move
    if (held || e.type !== "pointermove") pressed = last;
  };
  for (const sign of SIGNS) window.addEventListener(sign, used, { capture: true, passive: true });
  return {
    resting: (restMs) => document.hidden || performance.now() - last >= restMs,
    handsFree: (ms) => document.hidden || (!held && performance.now() - pressed >= ms),
    end: () => { for (const sign of SIGNS) window.removeEventListener(sign, used, { capture: true }); },
  };
}
