// pinnedoffset.ts — how tall the builder's pinned header is now (2026-12-15).
// The header sticks to the top while the page scrolls (svgBuilder.css
// `.bld-header`) and wraps onto more lines in a narrow window, so anything
// pinned under it — the Final artboards filters and head, `.bld-artboards-top`
// — needs its real height: it is written to `--bld-header-h` on the panel and
// kept right while the header resizes.
import { useEffect, type RefObject } from "react";

export const HEADER_HEIGHT_VAR = "--bld-header-h";

export function usePinnedHeaderHeight(header: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const node = header.current;
    const panel = node?.closest<HTMLElement>(".bld-panel") ?? null;
    if (node === null || panel === null) return undefined;
    const measure = () => panel.style.setProperty(HEADER_HEIGHT_VAR, `${Math.round(node.offsetHeight)}px`);
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, [header]);
}
