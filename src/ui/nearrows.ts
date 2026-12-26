// nearrows.ts — which rows of a list are near the visible area (2026-12-26, out of LazyPreview.tsx;
// docs/current/sor/lazy-previews.md). ONE IntersectionObserver per scroll area and look-ahead watches every element of
// that list, on the list's real scroll container: watching the window would let that container clip the look-ahead away.

/** How many rows beyond the visible edges load ahead. */
export const EDGE_ROWS = 15;
/** Space a row adds around its preview (padding, text lines). */
const ROW_GAP = 24;

/** Told when the element comes near or goes far; true = it needs no more watching. */
export type Sight = (near: boolean, entry: IntersectionObserverEntry) => boolean;

interface Watch { root: Element | null; margin: number; observer: IntersectionObserver; seen: Map<Element, Sight> }

/** Shared observers: one per (scroll root, look-ahead). */
const watches = new Map<Element | null, Map<number, Watch>>();

function watchOf(root: Element | null, margin: number): Watch {
  const byMargin = watches.get(root) ?? new Map<number, Watch>();
  watches.set(root, byMargin);
  const hit = byMargin.get(margin);
  if (hit) return hit;
  const seen = new Map<Element, Sight>();
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) if (seen.get(entry.target)?.(entry.isIntersecting, entry) === true) leave(watch, entry.target);
  }, { root, rootMargin: `${margin}px 0px ${margin}px 0px` });
  const watch = { root, margin, observer, seen };
  byMargin.set(margin, watch);
  return watch;
}

/** An observer with nothing left to watch lets go of its scroll area. */
function leave(watch: Watch, el: Element): void {
  watch.seen.delete(el);
  watch.observer.unobserve(el);
  if (watch.seen.size > 0) return;
  const byMargin = watches.get(watch.root);
  if (byMargin?.get(watch.margin) !== watch) return;
  watch.observer.disconnect();
  byMargin.delete(watch.margin);
  if (byMargin.size === 0) watches.delete(watch.root);
}

/**
 * The ancestor that REALLY scrolls vertically: overflow-y auto/scroll AND taller content than its box. `overflow-y` alone
 * is not enough — a list table with only `overflow-x: auto` computes `overflow-y: auto` too, yet is as tall as all its
 * rows; watched there, every row counts as visible and everything loads (the 2026-11-06 bug). Nothing measurable yet (a
 * hidden tab has no layout): the app's scrolling area, never the window — whose clipping would cut the look-ahead away.
 */
function findScrollRoot(el: Element): Element | null {
  for (let p = el.parentElement; p !== null; p = p.parentElement) {
    const overflow = getComputedStyle(p).overflowY;
    if ((overflow === "auto" || overflow === "scroll") && p.scrollHeight > p.clientHeight + 1) return p;
  }
  return el.closest(".app-main");
}

/** The area of every watched row. What lies in a row has the same one: a preview coming in measures nothing (2026-12-26). */
const areas = new WeakMap<Element, Element | null>();
function rowAround(el: Element): Element | null {
  for (let p = el.parentElement; p !== null; p = p.parentElement) if (areas.has(p)) return p;
  return null;
}

/** The rows of a list are mounted together: their area is measured for the first of them (it was 1.4 s for 2,952 rows). */
let found = new Map<Element, Element | null>();
function scrollRootOf(el: Element): Element | null {
  const list = el.parentElement, row = rowAround(el);
  if (row !== null) return areas.get(row) ?? null;
  if (list === null) return null;
  if (!found.has(list)) {
    if (found.size === 0) queueMicrotask(() => { found = new Map(); });
    found.set(list, findScrollRoot(el));
  }
  return found.get(list) ?? null;
}

/** Tells `sight` about `el` as it comes within EDGE_ROWS rows of the visible area; answers the end of it. */
export function watchNear(el: Element, rowSize: number, sight: Sight): () => void {
  const margin = Math.ceil((EDGE_ROWS * (rowSize + ROW_GAP)) / 250) * 250; // shared in 250 px steps
  const area = scrollRootOf(el), watch = watchOf(area, margin);
  areas.set(el, area);
  watch.seen.set(el, sight);
  watch.observer.observe(el);
  return () => leave(watch, el);
}

export const canWatch = (): boolean => typeof IntersectionObserver === "function";
