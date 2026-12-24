// sheetstore.ts — the small preview's state (2026-12-24): is it open (this page only), and its remembered look —
// icon size, gap, guides, status marks. The pinned bar's button, the popup and the list's scope follow it.
import { useSyncExternalStore } from "react";
import { isRecord } from "../../lib/isrecord";
import { GAP_MAX, ICON_MAX, ICON_MIN } from "../../lib/svgsheet";
import { readKey, writeKey } from "../../state/safestorage";

export const SHEET_PREFS_KEY = "iconSplitter.svg.sheet.v1";

export interface SheetPrefs {
  /** The icons' size in px at 100 %. */
  size: number;
  gap: number;
  /** The frame of every icon's box. */
  guides: boolean;
  /** A dot in the colour of the review status. */
  marks: boolean;
}

export const DEFAULT_SHEET_PREFS: SheetPrefs = { size: 48, gap: 16, guides: false, marks: true };

/** A whole number inside the limits, else `fallback`. */
function limited(raw: unknown, min: number, max: number, fallback: number): number {
  return typeof raw === "number" && Number.isFinite(raw) ? Math.min(max, Math.max(min, Math.round(raw))) : fallback;
}

export function parseSheetPrefs(raw: unknown): SheetPrefs {
  if (!isRecord(raw)) return DEFAULT_SHEET_PREFS;
  const d = DEFAULT_SHEET_PREFS;
  return {
    size: limited(raw.size, ICON_MIN, ICON_MAX, d.size),
    gap: limited(raw.gap, 0, GAP_MAX, d.gap),
    guides: raw.guides === true,
    marks: raw.marks !== false,
  };
}

export function loadSheetPrefs(): SheetPrefs {
  try { return parseSheetPrefs(JSON.parse(readKey(SHEET_PREFS_KEY) ?? "null")); } catch { return DEFAULT_SHEET_PREFS; }
}

let open = false;
let prefs: SheetPrefs | null = null;
const listeners = new Set<() => void>();
const emit = () => { for (const fn of [...listeners]) fn(); };

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function setSheetOpen(on: boolean): void {
  if (open === on) return;
  open = on;
  emit();
}

const isOpen = () => open;
const currentPrefs = () => (prefs ??= loadSheetPrefs());

export function patchSheetPrefs(patch: Partial<SheetPrefs>): void {
  prefs = parseSheetPrefs({ ...currentPrefs(), ...patch });
  writeKey(SHEET_PREFS_KEY, JSON.stringify(prefs));
  emit();
}

export const useSheetOpen = (): boolean => useSyncExternalStore(subscribe, isOpen);
export const useSheetPrefs = (): SheetPrefs => useSyncExternalStore(subscribe, currentPrefs);

/** A new page: closed, and the look is read again. */
export function resetSheetStore(): void {
  open = false;
  prefs = null;
  emit();
}
