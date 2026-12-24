// useSheetPlace.ts — where the small preview lies (2026-12-24): over the list, right under the pinned bar, so that
// the bar (background, stroke, bulk actions, the switch itself) stays in use. Opening scrolls the bar up first. It
// goes down to the window's edge, over the activity log: the icons need the height, and the log is back on closing.
import { useLayoutEffect, type RefObject } from "react";

/** The popup keeps this height even when the page is scrolled up to the settings above the bar. */
const MIN_HEIGHT = 260;

function place(sheet: HTMLElement, pin: Element, main: Element): void {
  const m = main.getBoundingClientRect(), p = pin.getBoundingClientRect();
  const top = Math.max(m.top, Math.min(p.bottom, window.innerHeight - MIN_HEIGHT));
  Object.assign(sheet.style, { left: `${m.left}px`, top: `${top}px`, width: `${m.width}px` });
}

/**
 * While the sheet is the thing shown, the page carries a mark: the covered rows and "Back to top" are not painted
 * (svgSheet.css). A mark, not `:has()` — that made the browser check the whole page again for every icon that came in
 * (2026-12-24, 264 icons of 1,500: 2.0 s; with the mark and the contained cells 0.6 s).
 */
function useCoverMark(sheet: RefObject<HTMLElement | null>, active: boolean): void {
  useLayoutEffect(() => {
    const main = sheet.current?.closest(".app-main");
    if (!main || !active) return undefined;
    main.setAttribute("data-small-preview", "");
    return () => main.removeAttribute("data-small-preview");
  }, [sheet, active]);
}

/** `active`: the Generate SVG tab is the one shown. */
export function useSheetPlace(sheet: RefObject<HTMLElement | null>, active: boolean): void {
  useCoverMark(sheet, active);
  useLayoutEffect(() => {
    const node = sheet.current;
    const pin = node?.parentElement?.querySelector(".svg-bulkbar-pin");
    const main = node?.closest(".app-main");
    if (!node || !pin || !main) return undefined;
    main.scrollTop += Math.max(0, pin.getBoundingClientRect().top - main.getBoundingClientRect().top);
    const follow = () => place(node, pin, main);
    follow();
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(follow);
    sizes?.observe(pin);
    sizes?.observe(main);
    main.addEventListener("scroll", follow, { passive: true });
    return () => { sizes?.disconnect(); main.removeEventListener("scroll", follow); };
  }, [sheet]);
}
