// adobesettings.ts — the answers of the "Adobe submit" window, kept in this
// browser. "Created with AI" is off until the user ticks it (user, 2026-12-23:
// "mark files as AI only if popup submit has this feature on").
// The test run ("stop before the last Submit") is never remembered.

import { isRecord } from "../lib/isrecord";
import { ADOBE_CATEGORIES, GRAPHIC_RESOURCES } from "../lib/stockupload/adobecategories";
import { readKey, writeKey } from "../state/safestorage";

export const ADOBE_SETTINGS_KEY = "iconSplitter.stockUpload.adobeSubmit.v1";
export interface AdobeSettings { category: string; ai: boolean }

function parsed(): unknown {
  try {
    return JSON.parse(readKey(ADOBE_SETTINGS_KEY) ?? "null");
  } catch {
    return null;
  }
}

export function loadAdobeSettings(): AdobeSettings {
  const raw = parsed();
  if (!isRecord(raw)) return { category: GRAPHIC_RESOURCES, ai: false };
  return {
    category: ADOBE_CATEGORIES.find(([value]) => value === raw.category)?.[0] ?? GRAPHIC_RESOURCES,
    ai: raw.ai === true, // the three-way answer of before was a word: read as off
  };
}

export function saveAdobeSettings(settings: AdobeSettings): void {
  writeKey(ADOBE_SETTINGS_KEY, JSON.stringify({ v: 1, ...settings }));
}
