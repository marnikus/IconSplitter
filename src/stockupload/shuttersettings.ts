// shuttersettings.ts — the category of the "Shutterstock submit" window, kept in this
// browser. The test run is never remembered.

import { isRecord } from "../lib/isrecord";
import { SHUTTER_CATEGORIES, SHUTTER_DEFAULT } from "../lib/stockupload/shutterstock";
import { readKey, writeKey } from "../state/safestorage";

export const SHUTTER_SETTINGS_KEY = "iconSplitter.stockUpload.shutterSubmit.v1";

export function loadShutterCategory(): string {
  try {
    const raw: unknown = JSON.parse(readKey(SHUTTER_SETTINGS_KEY) ?? "null");
    return SHUTTER_CATEGORIES.find((name) => isRecord(raw) && name === raw.category) ?? SHUTTER_DEFAULT;
  } catch {
    return SHUTTER_DEFAULT;
  }
}

export function saveShutterCategory(category: string): void {
  writeKey(SHUTTER_SETTINGS_KEY, JSON.stringify({ v: 1, category }));
}
