// declinedsettings.ts — how many images back the last check of Adobe's tab "Not
// accepted" looked, kept in this browser. 100 = one page at Adobe.

import { isRecord } from "../lib/isrecord";
import { readKey, writeKey } from "../state/safestorage";

export const DECLINED_COUNT_KEY = "iconSplitter.stockUpload.declinedCheck.v1";
const DEFAULT_COUNT = 100;
const MAX_COUNT = 10_000;

const valid = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= MAX_COUNT;

/** What the user wrote; null when it is no number of images. */
export function parseDeclinedCount(text: string): number | null {
  const n = Number(text.trim());
  return text.trim() !== "" && valid(n) ? n : null;
}

export function loadDeclinedCount(): number {
  try {
    const raw: unknown = JSON.parse(readKey(DECLINED_COUNT_KEY) ?? "null");
    return isRecord(raw) && valid(raw.count) ? raw.count : DEFAULT_COUNT;
  } catch {
    return DEFAULT_COUNT;
  }
}

export const saveDeclinedCount = (count: number): void => { writeKey(DECLINED_COUNT_KEY, JSON.stringify({ v: 1, count })); };
