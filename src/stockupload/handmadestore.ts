// handmadestore.ts — which exported files were made by hand (2026-12-23, user:
// "some files are uploaded without the mark created with AI, as it is done by
// hand"). Only these are kept: every other file counts as created with AI. The
// upload name is kept with the id, so the mark still works when the file's
// folder is not open. A change starts from what is STORED: another open tab of
// the app may have marked files since.

import { useSyncExternalStore } from "react";
import { isRecord } from "../lib/isrecord";
import { markOf, type HandmadeMarks } from "../lib/stockupload/handmade";
import { readKey, removeKey, writeKeyChecked, type WriteOutcome } from "../state/safestorage";

export const HANDMADE_KEY = "iconSplitter.stockUpload.handmade.v1";
const MAX_ENTRIES = 10_000;

let current: HandmadeMarks | null = null;
/** The last write did not reach the storage: this page's memory then holds more than it. */
let onlyInMemory = false;
const listeners = new Set<() => void>();

function parsed(text: string | null): HandmadeMarks {
  try {
    const raw: unknown = JSON.parse(text ?? "null");
    if (!isRecord(raw) || raw.v !== 1 || !isRecord(raw.items)) return {};
    const good = Object.entries(raw.items).filter((entry): entry is [string, string] => entry[0] !== "" && typeof entry[1] === "string" && entry[1] !== "");
    return Object.fromEntries(good.slice(-MAX_ENTRIES));
  } catch {
    return {};
  }
}

const stored = (): HandmadeMarks => (onlyInMemory && current !== null ? current : parsed(readKey(HANDMADE_KEY)));

const tell = (): void => { for (const listener of [...listeners]) listener(); };

export const getHandmadeMarks = (): HandmadeMarks => (current ??= stored());

/** Reads the storage again; the submit window does it, because the marks are a statement to Adobe. */
export function loadHandmadeMarks(): HandmadeMarks {
  const next = stored();
  if (JSON.stringify(next) !== JSON.stringify(current)) { current = next; tell(); }
  return getHandmadeMarks();
}

/** `null` takes a mark away. */
export function patchHandmadeMarks(patch: Readonly<Record<string, string | null>>): WriteOutcome {
  const next = Object.entries({ ...stored(), ...patch }).filter((entry): entry is [string, string] => entry[1] !== null);
  current = Object.fromEntries(next.slice(-MAX_ENTRIES));
  const outcome = writeKeyChecked(HANDMADE_KEY, JSON.stringify({ v: 1, items: current }));
  onlyInMemory = outcome !== "ok";
  tell();
  return outcome;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const useHandmadeMarks = (): HandmadeMarks => useSyncExternalStore(subscribe, getHandmadeMarks);

/** One row's own mark: only the rows that change are drawn again. */
export const useIsHandmade = (id: string): boolean => useSyncExternalStore(subscribe, () => markOf(getHandmadeMarks(), id) !== null);

/** For tests; `keys` false forgets only this page's memory, as a reload does. */
export function resetHandmadeMarks(keys = true): void {
  if (keys) removeKey(HANDMADE_KEY);
  current = null;
  onlyInMemory = false;
  tell();
}
