// VariantTiles.tsx — every variant of one preview at once, in the preview's own
// area (2026-12-03 for AI sources, 2026-12-24 also for SVG versions; user). The
// chosen one is the 2 × 2 tile at the top-left; the others are small tiles around
// it, each with its label in the corner (lib/variantgrid lays them out). A click
// picks that variant. Hover (or ← → while the grid is hovered or focused) opens a
// popover about the area's size BESIDE the panel; the arrows only step the
// popover, Enter or a click picks, Escape closes it. Only one popover is open at
// a time, and any scroll or the pointer moving off the grid closes it (a scroll
// sends no mouseleave). What a variant LOOKS like is its caller's: VariantGrid
// draws images, SvgVersions draws SVG documents.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { orderVariants, popoverPlacement, variantLayout, type VariantTile } from "../lib/variantgrid";

export interface Variant { key: string; label: string; path: string; version: number | null }

/** Where a variant is drawn. */
export type VariantPlace = "big" | "small" | "popover";

export interface VariantTilesProps {
  id: string;
  /** The test-id stem of this kind: `svg-ai` or `svg-ver`. */
  ids: string;
  /** What the tiles are, for the grid's accessible name. */
  what: string;
  variants: Variant[];
  selected: string;
  box: { width: number; height: number };
  onPick: (version: number | null) => void;
  titleOf: (v: Variant, active: boolean) => string;
  art: (v: Variant, place: VariantPlace) => ReactNode;
  /** The chosen tile's own live content, at the tile's size: the tile is then no button (its label is) and opens no popover. */
  face?: (size: number) => ReactNode;
  /** The colour behind the artwork; absent = the tiles' own white. */
  background?: string;
  /** A light edge for the tiles, when the colour is too dark to see where one ends. */
  outline?: boolean;
}

export default function VariantTiles(p: VariantTilesProps) {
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
    <div ref={panel} className="variant-grid" data-testid={`${p.ids}-grid-${p.id}`} tabIndex={0}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      onMouseLeave={close} aria-label={`${p.what}: click to accept, ← → to step the preview`}>
      {order.map((v, i) => (p.face !== undefined && v.key === p.selected
        ? <FaceTile key={v.key} p={p} variant={v} tile={layout.tiles[i]} onHover={close} />
        : <GridTile key={v.key} p={p} variant={v} tile={layout.tiles[i]} onHover={() => setHover(i)} />))}
      {hover !== null && order[hover] && (
        <VariantPopover p={p} variant={order[hover]} panel={panel.current} size={Math.max(p.box.width, p.box.height)} />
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

interface GridKeys { order: Variant[]; hover: number | null; setHover: (i: number | null) => void; onPick: VariantTilesProps["onPick"]; active: boolean }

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

interface TileProps { p: VariantTilesProps; variant: Variant; tile: VariantTile; onHover: () => void }

/** Below this a label would hide the whole picture: it then shows on hover only. */
const TINY = 48;

function tileClass(p: VariantTilesProps, tile: VariantTile, active: boolean): string {
  const size = tile.big ? " big" : tile.size < TINY ? " tiny" : "";
  return `variant-tile${size}${active ? " active" : ""}${p.outline ? " outlined" : ""}`;
}

const tileStyle = (p: VariantTilesProps, tile: VariantTile) =>
  ({ left: tile.x, top: tile.y, width: tile.size, height: tile.size, background: p.background });

function GridTile({ p, variant, tile, onHover }: TileProps) {
  const active = variant.key === p.selected;
  // the tiles change places on a pick, so the second click of a double-click would hit another one
  const pick = (e: React.MouseEvent) => { e.stopPropagation(); if (e.detail < 2) p.onPick(variant.version); };
  return (
    <button type="button" className={tileClass(p, tile, active)} style={tileStyle(p, tile)}
      data-testid={`${p.ids}-chip-${p.id}-${variant.key}`} data-active={active ? "true" : "false"} aria-pressed={active}
      title={p.titleOf(variant, active)} onMouseEnter={onHover} onFocus={onHover} onClick={pick}>
      {p.art(variant, tile.big ? "big" : "small")}
      <span className="variant-tile-label">{variant.label}</span>
    </button>
  );
}

/** The chosen tile as a live preview; the label in its corner is the button that picks it. */
function FaceTile({ p, variant, tile, onHover }: TileProps) {
  return (
    <div className={`${tileClass(p, tile, true)} face`} style={tileStyle(p, tile)} onMouseEnter={onHover}>
      {p.face?.(tile.size)}
      <button type="button" className="variant-tile-label" data-testid={`${p.ids}-chip-${p.id}-${variant.key}`}
        data-active="true" aria-pressed title={p.titleOf(variant, true)}
        onClick={(e) => { e.stopPropagation(); p.onPick(variant.version); }}>{variant.label}</button>
    </div>
  );
}

interface PopoverProps { p: VariantTilesProps; variant: Variant; panel: HTMLDivElement | null; size: number }

/** The large preview beside the panel; fixed, so no row clips it. */
function VariantPopover({ p, variant, panel, size }: PopoverProps) {
  const r = panel?.getBoundingClientRect() ?? { x: 0, y: 0, width: 0, height: 0 };
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  const big = Math.min(size, viewport.width - 32, viewport.height - 16);
  const at = popoverPlacement({ panel: { x: r.x, y: r.y, width: r.width, height: r.height }, size: big, viewport });
  return createPortal(
    <div className="variant-popover" data-testid={`${p.ids}-popover-${p.id}`}
      style={{ left: at.left, top: at.top, width: big, height: big, background: p.background }}>
      {p.art(variant, "popover")}
      <span className="variant-tile-label">{variant.label}</span>
      <span className="variant-popover-hint">← → step · Enter accept · Esc close</span>
    </div>,
    document.body,
  );
}
