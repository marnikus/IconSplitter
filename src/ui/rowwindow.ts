// rowwindow.ts — a long list costs only the rows near the screen (2026-12-26, docs/current/sor/lazy-previews.md; user:
// "the freezing of page by rerendering is real"). All ~2,950 rows of Generate SVG, ~78 elements each, were laid out at
// once and again with every change. Now a row is
//   * a frame with its checkbox (its height comes from the list's own CSS) until it comes near for the first time;
//   * filled from then on: what is open or typed in it stays;
//   * skipped by the browser while it is far, frame or filled (`data-far` → index.css), at the height it had. With 2,950
//     rows one layout takes 11 ms so, and 51 ms without.
import { useContext, useEffect, useLayoutEffect, useState, type RefObject } from "react";
import { EAGER_ROWS, RowIndex } from "./LazyPreview";
import { canWatch, watchNear } from "./nearrows";
import { useLazyPreviews } from "./lazypreviews";

const px = (value: string): number => Number.parseFloat(value) || 0;

/** The height inside its padding and border: what a skipped row must say it has, or the list would jump. */
function innerHeight(el: Element, height: number): number {
  const s = getComputedStyle(el);
  return height - px(s.paddingTop) - px(s.paddingBottom) - px(s.borderTopWidth) - px(s.borderBottomWidth);
}

/** More than its checkbox. */
const isFilled = (el: Element): boolean => el.childElementCount > 1;

function skip(el: HTMLElement, height: number): void {
  el.style.setProperty("contain-intrinsic-height", `${innerHeight(el, height)}px`);
  el.setAttribute("data-far", "");
}

function unskip(el: HTMLElement): void {
  if (!isFilled(el)) return; // a frame: it is filled in a moment
  el.removeAttribute("data-far");
  el.style.removeProperty("contain-intrinsic-height");
}

/** `always`: the active row — it is filled and never skipped. */
export function useRowShown(ref: RefObject<HTMLElement | null>, size: number, always = false): boolean {
  const lazy = useLazyPreviews(), index = useContext(RowIndex);
  const [near, setNear] = useState(false);
  const watched = lazy && index !== null && canWatch() && !always;
  useEffect(() => {
    const el = ref.current;
    if (!watched || el === null) return undefined;
    const end = watchNear(el, size, (isNear, { boundingClientRect: { height } }) => {
      if (isNear) { unskip(el); setNear(true); } else if (height > 0 && isFilled(el)) skip(el, height); // 0: the whole tab is hidden
      return false;
    });
    return () => { end(); unskip(el); };
  }, [watched, ref, size]);
  useEffect(() => { if (always) setNear(true); }, [always]); // active no more: it stays filled
  const shown = !watched || near || (index !== null && index < EAGER_ROWS);
  useLayoutEffect(() => { ref.current?.toggleAttribute("data-far", !shown); }, [ref, shown]); // before it is laid out
  return shown;
}
