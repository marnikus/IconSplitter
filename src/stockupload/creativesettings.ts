// creativesettings.ts — the user's answers for every product on Creative Market (the card in
// the stock panel, StockCreativeSettings.tsx), kept with the app's other settings.

import { useSyncExternalStore } from "react";
import { creativeSettingsOf, isCreative, type CreativeSettings } from "../lib/stockupload/creativemarket";
import type { StockFtpPreset } from "../lib/stockupload/types";
import { readKey, writeKey } from "../state/safestorage";

export const CREATIVE_SETTINGS_KEY = "iconSplitter.stockUpload.creativeMarket.v1";

function parse(text: string | null): CreativeSettings {
  try { return creativeSettingsOf(JSON.parse(text ?? "null")); } catch { return creativeSettingsOf(null); }
}

let text = readKey(CREATIVE_SETTINGS_KEY), current = parse(text);
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

/** What is stored now; the same object until it changes. */
export function loadCreativeSettings(): CreativeSettings {
  const stored = readKey(CREATIVE_SETTINGS_KEY);
  if (stored !== text) { text = stored; current = parse(stored); }
  return current;
}
/** The card stands in the stock panel and in the window of ⏱ Auto upload: both show the same answers at once. */
export const useCreativeSettings = (): CreativeSettings => useSyncExternalStore(subscribe, loadCreativeSettings);

export function saveCreativeSettings(settings: CreativeSettings): void {
  writeKey(CREATIVE_SETTINGS_KEY, JSON.stringify({ v: 2, ...settings }));
  for (const fn of [...listeners]) fn();
}

/** Why an upload to these stocks may not start: the shop asks about AI, and only the user can answer. */
export function creativeRefusal(stocks: readonly StockFtpPreset[]): string | null {
  if (!stocks.some(isCreative) || loadCreativeSettings().ai !== null) return null;
  return "Creative Market asks whether generative AI was used. Answer Yes or No first: stock panel → Creative Market.";
}
