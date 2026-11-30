// stylepaints.ts — each icon STYLE has its own colours (2026-11-30, user:
// "changing the colour of the fill or stroke of one style must have no impact
// on another style"). A colored icon's stroke colour, stroke width and fill
// colour live per style in `icons.styles` ("" / 0 = each icon's own). A style
// with no entry yet uses the sheet's old shared `coloredStroke / coloredFill /
// coloredStrokeWidth` (configs saved before); once a style is edited it has
// its own entry and never follows another style again. Pure.

import { isRecord } from "../isrecord";
import { RANGES, clampTo } from "./ranges";
import type { SheetConfig } from "./types";

type Icons = SheetConfig["icons"];

export interface StylePaint { stroke: string; fill: string; width: number }

/** The shared field each per-style value stands for. */
export const PAINT_FIELD = { coloredStroke: "stroke", coloredFill: "fill", coloredStrokeWidth: "width" } as const;
export type PaintKey = keyof typeof PAINT_FIELD;
export const isPaintKey = (key: string): key is PaintKey => key in PAINT_FIELD;

/** The colours icons of `style` are drawn with: its own entry, else the old shared ones. */
export function stylePaintOf(icons: Icons, style: string): StylePaint {
  return icons.styles?.[style] ?? { stroke: icons.coloredStroke, fill: icons.coloredFill, width: icons.coloredStrokeWidth };
}

/** The icon settings as one style's icons see them (the shared fields set to that style's colours). */
export function iconsForStyle(icons: Icons, style: string): Icons {
  const p = stylePaintOf(icons, style);
  return { ...icons, coloredStroke: p.stroke, coloredFill: p.fill, coloredStrokeWidth: p.width };
}

/** One style's colours changed — every other style, and the shared fields, untouched. */
export function withStylePaint(icons: Icons, style: string, patch: Partial<StylePaint>): Icons {
  return { ...icons, styles: { ...icons.styles, [style]: { ...stylePaintOf(icons, style), ...patch } } };
}

const STYLE_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const hexOr = (v: unknown): string => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : "");
const widthOr = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? clampTo(RANGES.strokeWidth, v) : 0);

/** The saved per-style colours, field by field (RULE 13): style names only; a bad value = the icons' own. */
export function parseStylePaints(raw: unknown): Record<string, StylePaint> | undefined {
  if (!isRecord(raw)) return undefined;
  const out: Record<string, StylePaint> = {};
  for (const [name, v] of Object.entries(raw)) {
    if (STYLE_NAME.test(name) && isRecord(v)) out[name] = { stroke: hexOr(v.stroke), fill: hexOr(v.fill), width: widthOr(v.width) };
  }
  return Object.keys(out).length === 0 ? undefined : out;
}
