// HoverPreview.tsx — the quick preview that floats beside a small thumbnail
// while the pointer (or the keyboard focus) is on it. Born in the Stock Upload
// history (StockUploadHistoryFiles); since 2026-12-15 one owner, also used by
// the SVG builder's artboard thumbnails (user: "same as in the history of
// uploads — reuse code"). It never takes the pointer (`pointer-events: none`),
// stays inside the window, and is not shown for a thumbnail already as tall as
// the popup itself.
import { useState } from "react";

export interface HoverAt { left: number; top: number }
/** The room the popup needs on screen (its CSS max size). */
export interface HoverRoom { width: number; height: number }

export const HOVER_SMALL: HoverRoom = { width: 240, height: 200 };
/** A whole artboard (`.stock-history-hover-preview.is-large`). */
export const HOVER_LARGE: HoverRoom = { width: 760, height: 560 };

/** Right of the thumbnail, pulled back inside the window; null when the thumbnail is already that tall. */
export function hoverPreviewAt(el: Element, room: HoverRoom = HOVER_SMALL): HoverAt | null {
  const rect = el.getBoundingClientRect();
  if (rect.height >= room.height) return null;
  return { left: Math.max(8, Math.min(rect.right + 8, window.innerWidth - room.width)),
    top: Math.max(8, Math.min(rect.top, window.innerHeight - room.height)) };
}

type Over = { currentTarget: Element };

/** Where to float the popup now (null = hidden), and the four handlers the thumbnail takes. */
export function useHoverPreview(enabled: boolean, room: HoverRoom = HOVER_SMALL) {
  const [at, setAt] = useState<HoverAt | null>(null);
  const show = (e: Over) => { if (enabled) setAt(hoverPreviewAt(e.currentTarget, room)); };
  const hide = () => setAt(null);
  return { at: enabled ? at : null, on: { onMouseEnter: show, onMouseLeave: hide, onFocus: show, onBlur: hide } };
}

export default function HoverPreview({ at, src, alt, testid, large = false }: { at: HoverAt; src: string; alt: string; testid: string; large?: boolean }) {
  return <div className={`stock-history-hover-preview${large ? " is-large" : ""}`} role="tooltip" data-testid={testid} style={at}>
    <img src={src} alt={alt} style={{ width: "auto", height: "auto" }} />
  </div>;
}
