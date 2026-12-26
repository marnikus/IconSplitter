// creativetitles.ts — the Creative Market title of an icon or artboard (user, 2026-12-27: "add one more metadata field for
// creative market. But do not keep it in files … only in DB"). Kept with the app's state, which lives in the library
// database; never written into export.json, XMP or a file. A title belongs to the metadata title it was made from: when
// that one changes, it no longer counts.

import { useSyncExternalStore } from "react";
import { isRecord } from "../lib/isrecord";
import { cleanTitle, fitsTitle } from "../lib/stockupload/shorttitle";
import type { ExportedItem } from "../lib/stockupload/types";
import { readKey, writeKey } from "../state/safestorage";

export const CREATIVE_TITLES_KEY = "iconSplitter.stockUpload.creativeTitles.v1";

interface KeptTitle { title: string; /** The metadata title it stands for. */ of: string }
export type CreativeTitles = Readonly<Record<string, KeptTitle>>;
export type TitledItem = Pick<ExportedItem, "id" | "record">;

/** A damaged or too long one is left out, not the others. */
export function parseCreativeTitles(text: string | null): CreativeTitles {
  try {
    const raw: unknown = JSON.parse(text ?? "null"), kept = isRecord(raw) && isRecord(raw.titles) ? raw.titles : {};
    return Object.fromEntries(Object.entries(kept).flatMap(([id, t]) => (isRecord(t) && typeof t.title === "string" && typeof t.of === "string" && fitsTitle(t.title) ? [[id, { title: t.title, of: t.of }]] : [])));
  } catch { return {}; }
}

let text = readKey(CREATIVE_TITLES_KEY), current = parseCreativeTitles(text);
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

/** What is stored now: another window may have saved one since. */
export function getCreativeTitles(): CreativeTitles {
  const stored = readKey(CREATIVE_TITLES_KEY);
  if (stored !== text) { text = stored; current = parseCreativeTitles(stored); }
  return current;
}
export const useCreativeTitles = (): CreativeTitles => useSyncExternalStore(subscribe, getCreativeTitles);

const metaTitle = ({ record }: TitledItem): string => record.metadata?.title.trim() ?? "";

/** Keeps these titles; an empty one is taken away. One that is too long is not kept. */
export function saveCreativeTitles(titles: ReadonlyArray<readonly [TitledItem, string]>): void {
  const next: Record<string, KeptTitle> = { ...getCreativeTitles() };
  for (const [item, raw] of titles) {
    const title = cleanTitle(raw);
    if (title === "") delete next[item.id];
    else if (fitsTitle(title)) next[item.id] = { title, of: metaTitle(item) };
  }
  writeKey(CREATIVE_TITLES_KEY, JSON.stringify({ v: 1, titles: next }));
  for (const fn of [...listeners]) fn();
}

/** The one written for it, else its own when that is short enough; null = one must be written first. */
export function creativeTitleOf(item: TitledItem, titles = getCreativeTitles()): string | null {
  const kept = titles[item.id], own = metaTitle(item);
  if (kept !== undefined && kept.of === own) return kept.title;
  return fitsTitle(own) ? own : null;
}

export const withoutCreativeTitle = <T extends TitledItem>(items: readonly T[], titles = getCreativeTitles()): T[] =>
  items.filter((item) => metaTitle(item) !== "" && creativeTitleOf(item, titles) === null);
