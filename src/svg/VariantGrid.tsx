// VariantGrid.tsx — the AI-source variant grid (2026-12-03, user): every variant
// of a row's AI source at once, in the preview's own area. The chosen (main)
// one is the 2 × 2 tile at the top-left; the others are small tiles around it,
// each with its "v" label in the corner (lib/variantgrid lays them out). A
// click accepts that variant as the main source — the same onMain owner as the
// version chips, and each tile keeps the chip's testid and data-active. Hover
// (or ← → while the grid is hovered or focused) opens a popover about the area's
// size BESIDE the panel; the arrows only step the popover, Enter or a click
// accepts, Escape closes it. Only one popover is open at a time, and any scroll
// or the pointer moving off the grid closes it (a scroll sends no mouseleave).

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { DirHandleLike } from "../lib/fs";
import { orderVariants, popoverPlacement, variantLayout, type VariantTile } from "../lib/variantgrid";
import { useImageUrl } from "./useimageurl";

export interface Variant { key: string; label: string; path: string; version: number | null }

export interface VariantGridProps {
  rootRef: { current: DirHandleLike | null };
  id: string;
  variants: Variant[];
  selected: string;
  box: { width: number; height: number };
  onPick: (version: number | null) => void;
  onDims: (d: { w: number; h: number }) => void;
}

export default function VariantGrid(p: VariantGridProps) {
  const order = useMemo(() => orderVariants(p.variants.map((v) => v.key), p.selected)
    .map((k) => p.variants.find((v) => v.key === k)!), [p.variants, p.selected]);
  const layout = useMemo(() => variantLayout(order.length, p.box.width, p.box.height), [order.length, p.box.width, p.box.height]);
  const [hover, setHover] = useState<number | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);
  const [focused, setFocused] = useState(false);
  const close = useCallback(() => setHover(null), []);
  useOnePopover(panel, hover !== null, close);
  useGridKeys({ order, hover, setHover, onPick: p.onPick, active: hover !== null || focused });
  return (
    <div ref={panel} className="variant-grid" data-testid={`svg-ai-grid-${p.id}`} tabIndex={0}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      onMouseLeave={() => setHover(null)} aria-label="AI source variants: click to accept, ← → to step the preview">
      {order.map((v, i) => (
        <GridTile key={v.key} rootRef={p.rootRef} id={p.id} variant={v} tile={layout.tiles[i]} active={v.key === p.selected}
          onHover={() => setHover(i)} onPick={p.onPick} onDims={i === 0 ? p.onDims : undefined} />
      ))}
      {hover !== null && order[hover] && (
        <VariantPopover rootRef={p.rootRef} id={p.id} variant={order[hover]} panel={panel.current} size={Math.max(p.box.width, p.box.height)} />
      )}
    </div>
  );
}

/** The close of the one popover open now, across every grid. */
let closeOpen: (() => void) | null = null;

/**
 * While this grid's popover is open: it is the only one (opening it closes any
 * other grid's), and any scroll or a pointer move outside the grid closes it —
 * a list scrolled under a still pointer never sends mouseleave (2026-12-03, user).
 */
function useOnePopover(panel: RefObject<HTMLDivElement | null>, open: boolean, close: () => void): void {
  useEffect(() => {
    if (!open) return undefined;
    if (closeOpen !== null && closeOpen !== close) closeOpen();
    closeOpen = close;
    const onMove = (e: MouseEvent) => { if (!(e.target instanceof Node && panel.current?.contains(e.target))) close(); };
    window.addEventListener("scroll", close, true);
    window.addEventListener("mousemove", onMove, true);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("mousemove", onMove, true);
      if (closeOpen === close) closeOpen = null;
    };
  }, [panel, open, close]);
}

interface GridKeys { order: Variant[]; hover: number | null; setHover: (i: number | null) => void; onPick: VariantGridProps["onPick"]; active: boolean }

/** A key typed into a field belongs to the field. */
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/**
 * While a tile is hovered (focus not needed) or the grid is focused: ← → step
 * the popover through the variants, Enter accepts the shown one, Escape closes
 * it. A window listener, so plain mouse hover is enough; keys typed into a
 * field are left alone, and the list's own keys never see the ones handled.
 */
function useGridKeys({ order, hover, setHover, onPick, active }: GridKeys): void {
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (typing(e.target)) return;
      const n = order.length;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        const step = e.key === "ArrowRight" ? 1 : -1;
        setHover(((hover ?? (step > 0 ? -1 : 0)) + step + n) % n);
      } else if (e.key === "Enter" && hover !== null) onPick(order[hover].version);
      else if (e.key === "Escape") setHover(null);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [active, order, hover, setHover, onPick]);
}

interface TileProps {
  rootRef: VariantGridProps["rootRef"];
  id: string;
  variant: Variant;
  tile: VariantTile;
  active: boolean;
  onHover: () => void;
  onPick: VariantGridProps["onPick"];
  onDims?: VariantGridProps["onDims"];
}

function GridTile({ rootRef, id, variant, tile, active, onHover, onPick, onDims }: TileProps) {
  const url = useImageUrl(rootRef, variant.path);
  const style = { left: tile.x, top: tile.y, width: tile.size, height: tile.size };
  return (
    <button type="button" className={`variant-tile${tile.big ? " big" : ""}${active ? " active" : ""}`} style={style}
      data-testid={`svg-ai-chip-${id}-${variant.key}`} data-active={active ? "true" : "false"} aria-pressed={active}
      title={active ? "The AI source in use — click to accept it again" : `Accept ${variant.label} as the AI source`}
      onMouseEnter={onHover} onFocus={onHover} onClick={(e) => { e.stopPropagation(); onPick(variant.version); }}>
      {url !== null && <img src={url} alt={variant.label} loading="lazy" draggable={false}
        onLoad={onDims ? (e) => { const t = e.currentTarget; if (t.naturalWidth > 0) onDims({ w: t.naturalWidth, h: t.naturalHeight }); } : undefined} />}
      <span className="variant-tile-label">{variant.label}</span>
    </button>
  );
}

interface PopoverProps { rootRef: VariantGridProps["rootRef"]; id: string; variant: Variant; panel: HTMLDivElement | null; size: number }

/** The large preview beside the panel; fixed, so no row clips it. */
function VariantPopover({ rootRef, id, variant, panel, size }: PopoverProps) {
  const url = useImageUrl(rootRef, variant.path);
  const r = panel?.getBoundingClientRect() ?? { x: 0, y: 0, width: 0, height: 0 };
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  const big = Math.min(size, viewport.width - 32, viewport.height - 16);
  const p = popoverPlacement({ panel: { x: r.x, y: r.y, width: r.width, height: r.height }, size: big, viewport });
  return createPortal(
    <div className="variant-popover" data-testid={`svg-ai-popover-${id}`} style={{ left: p.left, top: p.top, width: big, height: big }}>
      {url !== null && <img src={url} alt={`${variant.label} — large preview`} />}
      <span className="variant-tile-label">{variant.label}</span>
      <span className="variant-popover-hint">← → step · Enter accept · Esc close</span>
    </div>,
    document.body,
  );
}
