// reveal.ts — an item opened with ✎ Edit is what the user wants to see (2026-12-28, docs/current/sor/edit-from-lists.md): the page is
// moved so that it starts right under what is pinned at the top, once, when the tab has laid itself out.
const LAID_OUT_MS = 80;
const GAP = 8;

const byId = (testid: string): Element | null => document.querySelector(`[data-testid="${testid}"]`);

function show(testid: string, pinned: string): void {
  const el = byId(testid), page = el?.closest(".app-main");
  if (el === null || !page) return;
  page.scrollTop += el.getBoundingClientRect().top - page.getBoundingClientRect().top - (byId(pinned)?.getBoundingClientRect().height ?? 0) - GAP;
}

/** Answers its cleanup. */
export function revealSoon(testid: string, pinned: string): () => void {
  const timer = setTimeout(() => show(testid, pinned), LAID_OUT_MS);
  return () => clearTimeout(timer);
}
