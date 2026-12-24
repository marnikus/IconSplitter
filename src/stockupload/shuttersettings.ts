// shuttersettings.ts — the answers of the "Shutterstock submit" window that stay in this
// browser: the category, and how the robot works the page. The test run is never remembered.

import { isRecord } from "../lib/isrecord";
import { SHUTTER_CATEGORIES, SHUTTER_DEFAULT } from "../lib/stockupload/shutterstock";
import { readKey, writeKey } from "../state/safestorage";
import type { StockUploadApi } from "./useStockUpload";

export const SHUTTER_SETTINGS_KEY = "iconSplitter.stockUpload.shutterSubmit.v1";

/** `vision`: read the page from its picture (2026-12-23); a record without it means no. */
export interface ShutterSettings { category: string; vision: boolean }

export function loadShutterSettings(): ShutterSettings {
  let raw: unknown = null;
  try { raw = JSON.parse(readKey(SHUTTER_SETTINGS_KEY) ?? "null"); } catch { /* a damaged record is the default */ }
  const saved = isRecord(raw) ? raw : {};
  return { category: SHUTTER_CATEGORIES.find((name) => name === saved.category) ?? SHUTTER_DEFAULT, vision: saved.vision === true };
}

export function saveShutterSettings({ category, vision }: ShutterSettings): void {
  writeKey(SHUTTER_SETTINGS_KEY, JSON.stringify({ v: 1, category, vision }));
}

/** The stock's own "title + description" choice, as for an upload to it. */
export function shutterCombines(g: StockUploadApi): boolean {
  const id = g.presetState.presets.find((p) => p.template === "shutterstock")?.id ?? "";
  return g.presetState.targetOptions?.[id]?.combineTitleDescription ?? g.model.prefs.combineTitleDescription;
}
