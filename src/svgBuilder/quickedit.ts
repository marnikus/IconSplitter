// quickedit.ts — what the pointer is over on the artboard, for the quick editor
// (2026-11-14), and what each kind of element lets the user change. The sheet
// lives in a shadow root, so the native event path is read (like the in-place
// text editor). Element marks come from compose/banner/svgAsset.
import type { NumRange } from "../lib/svgBuilder/ranges";
import { RANGES } from "../lib/svgBuilder/ranges";
import { isStyledIcon, styleLabel, styleOfId } from "../lib/svgBuilder/iconstyles";
import { isPaintKey, PAINT_FIELD, stylePaintOf, withStylePaint } from "../lib/svgBuilder/stylepaints";
import type { SheetConfig } from "../lib/svgBuilder/types";

/** `styled`: an icon of a registered style (`~colored_wiggle`, 2026-11-23) — its own stroke and fill settings. */
/** `line`: a Line banner's separator (2026-11-23) — its colour and width. */
export type QuickKind = "icon" | "styled" | "hero" | "title" | "subtitle" | "caption" | "block" | "line" | "banner" | "canvas";

export interface QuickTarget { kind: QuickKind; el: Element }

/** Plain marks, in priority order (after the cell and banner-text checks). */
const MARKS: readonly [string, QuickKind][] = [
  ["data-caption", "caption"], ["data-split-block", "block"], ["data-banner-line", "line"], ["data-banner", "banner"], ["data-artboard", "canvas"],
];

/** An outlined icon or a colored one (2026-11-23): both are icon cells. */
export const isIconKind = (kind: QuickKind): boolean => kind === "icon" || kind === "styled";

/** A cell's kind: its icon's style says outlined or colored. */
const cellKind = (el: Element): QuickKind => (isStyledIcon(el.getAttribute("data-asset-id") ?? "") ? "styled" : "icon");

/** The innermost marked element on the path decides; the hero's own icon belongs to the hero. */
function kindOf(el: Element): QuickKind | null {
  if (el.classList.contains("bld-cell")) return cellKind(el);
  const text = el.getAttribute("data-banner-text");
  if (text === "title" || text === "subtitle") return text;
  if (el.hasAttribute("data-banner-hero")) return "hero";
  const cell = el.getAttribute("data-cell-index");
  if (cell !== null && cell !== "-1") return cellKind(el);
  return MARKS.find(([attr]) => el.hasAttribute(attr))?.[1] ?? null;
}

export function quickTargetOf(path: readonly EventTarget[]): QuickTarget | null {
  for (const node of path) {
    if (!(node instanceof Element)) continue;
    if (node.closest?.(".bld-inline-text, .bld-quick") ?? false) return null; // our own editors
    const kind = kindOf(node);
    if (kind !== null) return { kind, el: node };
  }
  return null;
}

type Group = keyof SheetConfig;
/** `own` (2026-11-23): the empty value keeps each icon's own paint — its label names that choice. */
/** `style` (2026-11-30): a colored icon's slot edits that style's own colours only (stylepaints.ts). */
export interface ColorSlot { label: string; group: Group; key: string; own?: string; style?: string }
export interface SizeSlot { label: string; group: Group; key: string; range: NumRange; unit: string; own?: string; style?: string }

/** What each element offers: one colour, and maybe a stroke or text size (+ font for the title). */
/** `gap`: a second slider in the text panel (captions: the icon–caption gap). */
/** `textCase`: which banner case field the text panel switches (2026-11-15). */
/** `box`: the icon box size slider (2026-11-15). */
/** `fill`: a second colour, for the fills of a colored icon (2026-11-23). */
export interface QuickSpec { name: string; color: ColorSlot; fill?: ColorSlot; stroke?: SizeSlot; text?: SizeSlot; face?: boolean; gap?: SizeSlot; textCase?: "titleCase" | "subtitleCase"; box?: SizeSlot }

export const QUICK_SPECS: Readonly<Record<QuickKind, QuickSpec>> = {
  icon: {
    name: "Outlined icon", color: { label: "Icon color", group: "icons", key: "color" },
    stroke: { label: "Stroke width", group: "icons", key: "strokeWidth", range: RANGES.strokeWidth, unit: "px" },
    box: { label: "Icon box (all icons)", group: "icons", key: "box", range: RANGES.box, unit: "px" },
  },
  styled: {
    name: "Colored icon", color: { label: "Stroke color (colored icons)", group: "icons", key: "coloredStroke", own: "Own stroke colors" },
    fill: { label: "Fill color (colored icons)", group: "icons", key: "coloredFill", own: "Own fill colors" },
    stroke: { label: "Stroke width (colored icons)", group: "icons", key: "coloredStrokeWidth", range: RANGES.strokeWidth, unit: "px", own: "Own stroke widths" },
    box: { label: "Icon box (all icons)", group: "icons", key: "box", range: RANGES.box, unit: "px" },
  },
  hero: {
    name: "Banner icon", color: { label: "Accent color (icon and circle)", group: "banner", key: "accent" },
    stroke: { label: "Icon stroke", group: "banner", key: "heroStroke", range: RANGES.heroStroke, unit: "px" },
  },
  caption: {
    name: "Caption", color: { label: "Caption color", group: "grid", key: "captionColor" },
    text: { label: "Caption size", group: "grid", key: "captionSize", range: RANGES.captionSize, unit: "px" },
    gap: { label: "Gap to icon", group: "grid", key: "captionGap", range: RANGES.captionGap, unit: "px" },
  },
  title: {
    name: "Title", color: { label: "Title color", group: "banner", key: "textColor" },
    text: { label: "Title size", group: "banner", key: "titleSize", range: RANGES.titleSize, unit: "px" }, face: true, textCase: "titleCase",
    gap: { label: "Letter spacing", group: "banner", key: "titleTracking", range: RANGES.tracking, unit: "/100 em" },
  },
  subtitle: {
    name: "Subtitle", color: { label: "Subtitle color", group: "banner", key: "subtitleColor" },
    text: { label: "Subtitle size", group: "banner", key: "subtitleSize", range: RANGES.subtitleSize, unit: "px" }, textCase: "subtitleCase",
    gap: { label: "Letter spacing", group: "banner", key: "subtitleTracking", range: RANGES.tracking, unit: "/100 em" },
  },
  block: { name: "Banner block", color: { label: "Block color", group: "banner", key: "accent" } },
  line: { name: "Separator line", color: { label: "Line color", group: "banner", key: "lineColor" },
    stroke: { label: "Line width", group: "banner", key: "lineWidth", range: RANGES.lineWidth, unit: "px" } },
  banner: { name: "Banner", color: { label: "Banner background", group: "banner", key: "background" } },
  canvas: { name: "Background", color: { label: "Background color", group: "artboard", key: "background" } },
};

type AnySlot = { group: Group; key: string; style?: string };

/** One value of the config by slot (a style's slot: that style's own colour or width). */
export function slotValue(config: SheetConfig, slot: AnySlot): unknown {
  if (slot.style !== undefined && isPaintKey(slot.key)) return stylePaintOf(config.icons, slot.style)[PAINT_FIELD[slot.key]];
  return (config[slot.group] as unknown as Record<string, unknown>)[slot.key];
}

/** The config with one slot changed (a style's slot: only that style changes, 2026-11-30). */
export function withSlot(config: SheetConfig, slot: AnySlot, value: unknown): SheetConfig {
  if (slot.style !== undefined && isPaintKey(slot.key)) return { ...config, icons: withStylePaint(config.icons, slot.style, { [PAINT_FIELD[slot.key]]: value }) };
  return { ...config, [slot.group]: { ...config[slot.group], [slot.key]: value } };
}

const forStyle = <T extends ColorSlot | SizeSlot>(slot: T | undefined, style: string): T | undefined =>
  slot === undefined || !isPaintKey(slot.key) ? slot : { ...slot, style, label: slot.label.replace("(colored icons)", `(${styleLabel(style)})`) };

/** The style of the icon an element belongs to (its cell's asset id); "base" when none. */
export function styleOfElement(el: Element): string {
  return styleOfId(el.closest("[data-asset-id]")?.getAttribute("data-asset-id") ?? "");
}

/** What the toolbar offers on an element of `kind`; a colored icon's colours and width are those of its style. */
export function specFor(kind: QuickKind, style: string): QuickSpec {
  const spec = QUICK_SPECS[kind];
  if (kind !== "styled") return spec;
  return { ...spec, color: forStyle(spec.color, style) as ColorSlot, fill: forStyle(spec.fill, style), stroke: forStyle(spec.stroke, style) };
}
