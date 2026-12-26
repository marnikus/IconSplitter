// sheetstore.ts — the state of a tab's small preview (2026-12-24; one per tab since 2026-12-26): is it open (this page
// only), and its remembered look — size, gap, guides, marks. The pinned bar's button, the popup and the list follow it.
import { useSyncExternalStore } from "react";
import { isRecord } from "../../lib/isrecord";
import { GAP_MAX } from "../../lib/svgsheet";
import { readKey, writeKey } from "../../state/safestorage";

export interface SheetPrefs {
  /** The longer side of an icon's box in px at 100 %. */
  size: number;
  gap: number;
  /** The frame of every icon's box. */
  guides: boolean;
  /** The small dots that say an icon's status, or the stocks it is on. */
  marks: boolean;
}

/** `quick`: the buttons; `start`: before anything was chosen. */
export interface SheetSizes { quick: readonly number[]; min: number; max: number; start: number }

export interface SheetStore {
  sizes: SheetSizes;
  defaults: SheetPrefs;
  parse: (raw: unknown) => SheetPrefs;
  /** What is saved, read again. */
  load: () => SheetPrefs;
  setOpen: (on: boolean) => void;
  patch: (patch: Partial<SheetPrefs>) => void;
  useOpen: () => boolean;
  usePrefs: () => SheetPrefs;
  /** A new page: closed, and the look is read again. */
  reset: () => void;
}

/** A whole number inside the limits, else `fallback`. */
function limited(raw: unknown, min: number, max: number, fallback: number): number {
  return typeof raw === "number" && Number.isFinite(raw) ? Math.min(max, Math.max(min, Math.round(raw))) : fallback;
}

function parser(sizes: SheetSizes, d: SheetPrefs) {
  return (raw: unknown): SheetPrefs => (!isRecord(raw) ? d : {
    size: limited(raw.size, sizes.min, sizes.max, d.size),
    gap: limited(raw.gap, 0, GAP_MAX, d.gap),
    guides: typeof raw.guides === "boolean" ? raw.guides : d.guides,
    marks: typeof raw.marks === "boolean" ? raw.marks : d.marks,
  });
}

/** `key`: where the look is kept. `guides`: shown from the start. */
export function createSheetStore({ key, sizes, guides }: { key: string; sizes: SheetSizes; guides: boolean }): SheetStore {
  const defaults: SheetPrefs = { size: sizes.start, gap: 16, guides, marks: true }, parse = parser(sizes, defaults);
  let open = false, prefs: SheetPrefs | null = null;
  const listeners = new Set<() => void>();
  const emit = () => { for (const fn of [...listeners]) fn(); };
  const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
  const load = (): SheetPrefs => { try { return parse(JSON.parse(readKey(key) ?? "null")); } catch { return defaults; } };
  const isOpen = () => open, current = () => (prefs ??= load());
  return {
    sizes, defaults, parse, load,
    setOpen: (on) => { if (open !== on) { open = on; emit(); } },
    patch: (patch) => { prefs = parse({ ...current(), ...patch }); writeKey(key, JSON.stringify(prefs)); emit(); },
    useOpen: () => useSyncExternalStore(subscribe, isOpen),
    usePrefs: () => useSyncExternalStore(subscribe, current),
    reset: () => { open = false; prefs = null; emit(); },
  };
}
