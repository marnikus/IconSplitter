// prefsstore.ts — display-only builder preferences, validated on read.
import { isRecord } from "../lib/isrecord";
import type { Multi } from "../lib/multifilter";
import { ALL_STYLES, parseStyleFilter } from "../lib/svgBuilder/iconstyles";
import { clampZoom } from "../lib/zoom";
import { STAGE_ZOOM_MAX, STAGE_ZOOM_MIN } from "../lib/svgBuilder/stagezoom";
import { readKey, writeKey } from "../state/safestorage";

export const BUILDER_PREFS_KEY = "iconSplitter.svgBuilder.prefs.v1";

export type BuilderLayoutChoice = "editorial" | "masthead" | "plain" | "line" | "styles" | "custom";

export interface BuilderPrefs {
  /** Manual zoom; used only while `fit` is false. */
  zoom: number;
  /** Fit the artboard into the stage (reference default, recomputed on resize). */
  fit: boolean;
  providerOpen: boolean;
  /** Which layout preset the config came from; any manual edit makes it "custom". */
  layout: BuilderLayoutChoice;
  /** The metadata prompt + Gemini widget: folded or open, and a user-dragged height (null = natural). */
  metaOpen: boolean;
  metaHeight: number | null;
  /** The small % closeness numbers on the artboard. */
  showScores: boolean;
  /** Their opacity in %, 1–100. */
  scoreOpacity: number;
  /** Height of the saved-template pictures, the shared 48–800 px zoom (2026-11-13). */
  templateZoom: number;
  /** The small "used N times" index on each icon of the artboard (2026-11-13). */
  showUsage: boolean;
  /** Red layout guides over the artboard, and their opacity 1–100 (2026-11-13). */
  showGuides: boolean;
  guideOpacity: number;
  /** Which icon styles may be in sheets (2026-11-23, lib/svgBuilder/iconstyles.ts): "all", one, or several. */
  styles: Multi<string>;
  /** The styles a "Style set" artboard is filled with (2026-11-30, lib/svgBuilder/styleset.ts): "all", one, or several. */
  setStyles: Multi<string>;
  /** Metadata requests (2026-11-23): send the whole sheet with its banner (else only the icons); the answer's title replaces the banner words (else only the metadata). */
  metaFullSheet: boolean;
  metaTitleToBanner: boolean;
  /** How many artboards ＋ Artboard makes (2026-11-30, actions/batchartboards.ts): 1 = one start artboard, more = full sheets. */
  addCount: number;
  /** Auto-save (2026-11-30, actions/autosave.ts): template and artboard edits saved by themselves; leaving never asks. */
  autoSave: boolean;
  /** The stage's preview strip and ↑ ↓ follow the Final artboards filters (2026-12-15, artboardview.ts `stripArtboards`). */
  stripFiltered: boolean;
  /** Height of the Final artboards pictures, the shared 48–800 px zoom (2026-12-15). */
  artboardZoom: number;
}

export const ADD_COUNT_MAX = 50;
const countOf = (raw: unknown): number => (Number.isInteger(raw) && (raw as number) >= 1 && (raw as number) <= ADD_COUNT_MAX ? raw as number : 1);

export const DEFAULT_BUILDER_PREFS: BuilderPrefs = { zoom: 1, fit: true, providerOpen: true, layout: "editorial", metaOpen: true, metaHeight: null, showScores: true, scoreOpacity: 100, templateZoom: 140, showUsage: true, showGuides: false, guideOpacity: 70, styles: ALL_STYLES, setStyles: ALL_STYLES, metaFullSheet: false, metaTitleToBanner: true, addCount: 1, autoSave: false, stripFiltered: true, artboardZoom: 56 };
export const META_HEIGHT = { min: 160, max: 1200 } as const;
const LAYOUTS: readonly BuilderLayoutChoice[] = ["editorial", "masthead", "plain", "line", "styles", "custom"];

export function parseBuilderPrefs(raw: unknown): BuilderPrefs {
  if (!isRecord(raw)) return { ...DEFAULT_BUILDER_PREFS };
  return {
    zoom: num(raw.zoom, DEFAULT_BUILDER_PREFS.zoom, STAGE_ZOOM_MIN, STAGE_ZOOM_MAX),
    fit: raw.fit !== false,
    providerOpen: raw.providerOpen !== false,
    layout: LAYOUTS.includes(raw.layout as BuilderLayoutChoice) ? raw.layout as BuilderLayoutChoice : "custom",
    metaOpen: raw.metaOpen !== false,
    showScores: raw.showScores !== false,
    scoreOpacity: Math.round(num(raw.scoreOpacity, 100, 1, 100)),
    templateZoom: typeof raw.templateZoom === "number" ? clampZoom(raw.templateZoom) : DEFAULT_BUILDER_PREFS.templateZoom,
    showUsage: raw.showUsage !== false,
    showGuides: raw.showGuides === true,
    guideOpacity: Math.round(num(raw.guideOpacity, 70, 1, 100)),
    metaHeight: typeof raw.metaHeight === "number" ? num(raw.metaHeight, 0, META_HEIGHT.min, META_HEIGHT.max) || null : null,
    styles: parseStyleFilter(raw.styles),
    setStyles: parseStyleFilter(raw.setStyles),
    metaFullSheet: raw.metaFullSheet === true,
    metaTitleToBanner: raw.metaTitleToBanner !== false,
    addCount: countOf(raw.addCount),
    autoSave: raw.autoSave === true,
    stripFiltered: raw.stripFiltered !== false,
    artboardZoom: typeof raw.artboardZoom === "number" ? clampZoom(raw.artboardZoom) : DEFAULT_BUILDER_PREFS.artboardZoom,
  };
}

export function loadBuilderPrefs(): BuilderPrefs {
  return parseBuilderPrefs(readObject(BUILDER_PREFS_KEY));
}

export function saveBuilderPrefs(prefs: BuilderPrefs): void {
  writeKey(BUILDER_PREFS_KEY, JSON.stringify(parseBuilderPrefs(prefs)));
}

function num(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" ? value : Number.NaN;
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
}

function readObject(key: string): unknown {
  const text = readKey(key);
  if (!text) return null;
  try { return JSON.parse(text) as unknown; } catch { return null; }
}
