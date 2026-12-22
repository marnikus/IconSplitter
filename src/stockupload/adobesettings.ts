// adobesettings.ts — the answers of the "Adobe submit" window, kept in this
// browser. The AI answer has no default: until the user gives one, there is none.
// The test run ("stop before the last Submit") is never remembered.

import { isRecord } from "../lib/isrecord";
import { ADOBE_CATEGORIES, GRAPHIC_RESOURCES } from "../lib/stockupload/adobecategories";
import { ADOBE_AI_ANSWERS, type AdobeAi } from "../lib/stockupload/adobewebclient";
import { readKey, writeKey } from "../state/safestorage";

export const ADOBE_SETTINGS_KEY = "iconSplitter.stockUpload.adobeSubmit.v1";
export interface AdobeSettings { category: string; ai: AdobeAi | null }

function parsed(): unknown {
  try {
    return JSON.parse(readKey(ADOBE_SETTINGS_KEY) ?? "null");
  } catch {
    return null;
  }
}

export function loadAdobeSettings(): AdobeSettings {
  const raw = parsed();
  if (!isRecord(raw)) return { category: GRAPHIC_RESOURCES, ai: null };
  return {
    category: ADOBE_CATEGORIES.find(([value]) => value === raw.category)?.[0] ?? GRAPHIC_RESOURCES,
    ai: ADOBE_AI_ANSWERS.find((answer) => answer === raw.ai) ?? null,
  };
}

export function saveAdobeSettings(settings: AdobeSettings): void {
  writeKey(ADOBE_SETTINGS_KEY, JSON.stringify({ v: 1, ...settings }));
}
