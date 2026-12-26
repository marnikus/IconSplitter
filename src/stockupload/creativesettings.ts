// creativesettings.ts — the user's answers for every product on Creative Market (the card in
// the stock panel, StockCreativeSettings.tsx), kept with the app's other settings.

import { creativeSettingsOf, isCreative, type CreativeSettings } from "../lib/stockupload/creativemarket";
import type { StockFtpPreset } from "../lib/stockupload/types";
import { readKey, writeKey } from "../state/safestorage";

export const CREATIVE_SETTINGS_KEY = "iconSplitter.stockUpload.creativeMarket.v1";

export function loadCreativeSettings(): CreativeSettings {
  try { return creativeSettingsOf(JSON.parse(readKey(CREATIVE_SETTINGS_KEY) ?? "null")); } catch { return creativeSettingsOf(null); }
}

export function saveCreativeSettings(settings: CreativeSettings): void {
  writeKey(CREATIVE_SETTINGS_KEY, JSON.stringify({ v: 2, ...settings }));
}

/** Why an upload to these stocks may not start: the shop asks about AI, and only the user can answer. */
export function creativeRefusal(stocks: readonly StockFtpPreset[]): string | null {
  if (!stocks.some(isCreative) || loadCreativeSettings().ai !== null) return null;
  return "Creative Market asks whether generative AI was used. Answer Yes or No first: stock panel → Creative Market.";
}
