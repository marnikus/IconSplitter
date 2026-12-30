// types.ts — the SVG builder's public domain contracts. Pure data only: no
// React, filesystem or provider imports, so every rule can be tested alone.
import type { Multi } from "../multifilter";

export type BannerPosition = "left" | "right" | "top" | "bottom" | "none";
/** Masthead (2026-11-23 "line"): a coloured block, a block + accent split, or no colour with one separator line. */
export type BannerStyle = "solid" | "split" | "line";
export type SelectionMode = "similar" | "random" | "filtered";
export type CaptionCase = "upper" | "normal";
export type TitleFace = "sans" | "serif" | "mono";
/** Banner text case (2026-11-15): as typed, Capitalized Words, or UPPER. */
export type TextCase = "normal" | "capitalized" | "upper";
export type MetadataState = "empty" | "draft" | "invalid" | "accepted" | "edited";

export interface Rect { x: number; y: number; width: number; height: number }
/** One grid cell: `size` is the fitted icon box, `glyph` the stroke-aware drawing size inside it. */
/**
 * One drawn cell. `index` is its SLOT (2026-11-23: big icons leave out the cells they cover); `pos` its grid
 * position (absent = the same); `span` 2 = a big icon over 2 × 2 cells, `stroke` its own pen in px.
 */
export interface CellFrame { index: number; x: number; y: number; size: number; glyph: number; captionY: number; captionSize: number; pos?: number; span?: 2; stroke?: number }

export interface BuilderIconAsset {
  id: string;
  base: string;
  suffix: string;
  label: string;
  category: string;
  tags: readonly string[];
  svgPath: string;
  svgName: string;
  version: number;
  fingerprint: string;
  metaPath: string;
  approved: true;
  /** From `<pair-folder>/export/export.json` when present: the label is then this title. */
  title?: string;
  description?: string;
  /** The export metadata tags, as written. Also folded into `tags` for search and scoring. */
  keywords?: readonly string[];
  /** The export metadata's one-word Icon Name (2026-11-13): what the caption under the icon shows. */
  name?: string;
  /** The pair's AI preview image, relative to the root (icon-map.json), when known. */
  aiPath?: string;
  /** On 🗄 Database: its group (lib/library/groups, 0 = Ungrouped) and the group's name when listed; absent on Folders. */
  groupId?: number;
  group?: string;
}

/** The searchable metadata block of an icon's export record. */
export interface ExportMeta { title: string; description: string; tags: readonly string[]; name?: string }

/** The approved-row fields the builder needs; structurally supplied by discovery. */
export interface BuilderRowLike {
  id: string; base: string; suffix: string; dirPath: string;
  svgPath: string; svgName: string; version: number; fingerprint: string; metaPath: string;
  /** The pair's AI preview image (the upload row's `aiPath`), when known. */
  aiPath?: string;
}

export interface BuilderProfile { id: string; label: string; tags: readonly string[] }

/** The reference "Selection recipe": mode, metadata profile, threshold (%) and the Filtered category. */
export interface SelectionRecipe {
  mode: SelectionMode;
  profileId: string;
  threshold: number;
  category: string;
  /** Filtered on 🗄 Database: the picked groups instead of a category (2026-12-30). Said for one pick, never saved. */
  group?: Multi<string>;
  /** Similar: the "mean alike" (text vector) share in %, 0–100; the rest is "look alike" (image vector). */
  textWeight: number;
}

/** A pick that had to top up from the whole library reports how short its pool was. */
export interface SelectionShortfall { pool: number; cells: number }

export interface SelectionResult {
  ids: string[];
  shortfall: SelectionShortfall | null;
}

export interface SheetConfig {
  artboard: {
    width: number; height: number; background: string; padding: number; radius: number;
    /** Padding per side once one side was dragged on its own (2026-11-24, padsides.ts); null = `padding` on all four. */
    padSides: { top: number; right: number; bottom: number; left: number } | null;
  };
  grid: {
    columns: number; rows: number; gapX: number; gapY: number; captions: boolean;
    captionColor: string; captionSize: number; captionCase: CaptionCase;
    /** Extra space between an icon and its caption, px (2026-11-14). */
    captionGap: number;
    /** Big icons (2026-11-23, merges.ts): a 2 × 2 square by its top-left cell, which cell's icon (0–3), its own stroke (0 = the sheet's). */
    merges: { col: number; row: number; pick: number; strokeWidth: number }[];
    /** "Style set" layout (2026-11-30, styleset.ts): a new artboard shows ONE icon in its different styles, a cell each. */
    styleSet: boolean;
  };
  icons: {
    box: number; strokeWidth: number; color: string; linecap: "round" | "square";
    /** Icons of a registered style (`~colored_wiggle`, 2026-11-23): "" / 0 = each icon's own; else their strokes' colour and width, their fills' colour. */
    coloredStroke: string; coloredStrokeWidth: number; coloredFill: string;
    /** Per style (2026-11-30, stylepaints.ts): each style's own stroke / fill colour and width; absent = the shared fields above. */
    styles?: Record<string, { stroke: string; fill: string; width: number }>;
  };
  banner: {
    position: BannerPosition; size: number; background: string; accent: string;
    textColor: string; subtitleColor: string; style: BannerStyle;
    /** The Line masthead's separator (2026-11-23): its width in px and its colour. */
    lineWidth: number; lineColor: string;
    title: string; subtitle: string; titleSize: number; subtitleSize: number;
    titleFace: TitleFace; hero: boolean; heroIconId: string | null; divider: boolean;
    /** Text placement (2026-11-13): an inset from the banner edge, and per-text moves in px. */
    textPadding: number; titleDx: number; titleDy: number; subtitleDx: number; subtitleDy: number;
    /** Hero style (2026-11-14): icon size % and stroke px, circle size % and stroke px (0 hides the circles). */
    heroScale: number; heroStroke: number; ringScale: number; ringStroke: number;
    /**
     * Captions typed by hand, by icon id (2026-11-14): words of THIS template /
     * artboard like its title — never the icon's metadata; a missing id shows the icon's name.
     */
    captionTexts: Record<string, string>;
    /** Text box widths in px (2026-11-14): 0 = automatic (the reference character limits). */
    titleWidth: number; subtitleWidth: number;
    /** Edge banner row with equal gaps between its parts and both edges (2026-11-15, ⇔ Rebalance row). */
    edgeSpread: boolean;
    titleCase: TextCase; subtitleCase: TextCase;
    /** Rebalance the edge row on every draw (2026-11-15): texts / sizes may change, the balance stays. */
    autoRebalance: boolean;
    /** Rebalance proportions (2026-11-15): smallest gap % of the row, title % of the banner height, subtitle % of the title. */
    rowGapPct: number; titleFillPct: number; subRatioPct: number;
    /** Letter spacing offsets in 1/100 em (2026-11-15), added to each text's own spacing; 0 = the reference. */
    titleTracking: number; subtitleTracking: number;
  };
}

export interface SheetLayout {
  content: Rect;
  banner: Rect | null;
  grid: Rect | null;
  cells: readonly CellFrame[];
  fitScale: number;
  overflow: boolean;
  capacity: number;
}

export interface SheetMetadataValidation { ok: boolean; errors: readonly string[]; warnings: readonly string[] }

/** The upload tab's metadata fields (2026-11-14; were title / subtitle / keywords). */
export interface SheetMetadataFields {
  title: string;
  description: string;
  tags: readonly string[];
}

export interface SheetMetadata extends SheetMetadataFields {
  state: MetadataState;
  validation: SheetMetadataValidation | null;
  fingerprint: string | null;
}

export interface SourceFingerprint { id: string; fingerprint: string }

export interface SheetDocument {
  svg: string;
  placedIds: readonly string[];
  brokenIds: readonly string[];
  sourceFingerprints: readonly SourceFingerprint[];
  configFingerprint: string;
  metadata: SheetMetadata | null;
}

export interface SheetPreset {
  v: 1;
  version?: 1;
  generator?: string;
  created?: string;
  selection?: readonly string[];
  config: SheetConfig;
  placedIds: readonly string[];
  lockedIds: readonly string[];
  seed: number;
  recipe: SelectionRecipe;
  metadata: SheetMetadata | null;
  sources: readonly SourceFingerprint[];
}

export interface BuilderUndoPatch {
  config: SheetConfig;
  seed: number;
  lockedIds: readonly string[];
  recipe: SelectionRecipe;
}

export interface BuilderListView { query: string; category: string; sort: "name" | "category"; /** 🗄 Database: the groups, by id (lib/library/groups). */ group: Multi<string> }
