// pagerest.ts — is the page at rest? (2026-12-27) Work nobody waits for is done while the mouse, the wheel and the keyboard
// are still, so it is never felt; a page nobody looks at always rests. Listens only while somebody wants to know.
const SIGNS = ["pointermove", "pointerdown", "wheel", "keydown"] as const;

export interface PageRest { resting(restMs: number): boolean; end(): void }

export function watchPageRest(): PageRest {
  let last = -Infinity;
  const used = () => { last = performance.now(); };
  for (const sign of SIGNS) window.addEventListener(sign, used, { capture: true, passive: true });
  return {
    resting: (restMs) => document.hidden || performance.now() - last >= restMs,
    end: () => { for (const sign of SIGNS) window.removeEventListener(sign, used, { capture: true }); },
  };
}
