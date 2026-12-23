// autostore.ts — the settings of ⏱ Auto upload and how far it is, kept in this
// browser: a reload goes on with the same clock. Every open window of the app shows
// the same state; only one of them does the work (useAutoUpload.ts).

import { readKey, removeKey, writeKey } from "../state/safestorage";
import { AUTO_OFF, DEFAULT_AUTO, parseAuto, type AutoDoc, type AutoState } from "./automodel";

export const AUTO_UPLOAD_KEY = "iconSplitter.stockUpload.autoUpload.v1";

let current: AutoDoc = parseAuto(readKey(AUTO_UPLOAD_KEY));
const listeners = new Set<() => void>();
const tell = () => { for (const listener of [...listeners]) listener(); };

export const getAuto = (): AutoDoc => current;
export const autoUploadIsOn = (): boolean => current.state.since > 0;

export function setAuto(next: AutoDoc): void {
  current = next;
  writeKey(AUTO_UPLOAD_KEY, JSON.stringify({ v: 1, ...next }));
  tell();
}

export const setAutoState = (state: AutoState): void => setAuto({ ...current, state });

/** Another window of the app changed it. */
function onStorage(e: StorageEvent): void {
  if (e.key !== AUTO_UPLOAD_KEY) return;
  current = parseAuto(readKey(AUTO_UPLOAD_KEY));
  tell();
}

export function subscribeAuto(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

/** For tests; `stored` false forgets only this page's memory, as a reload does. */
export function resetAuto(stored = true): void {
  if (stored) removeKey(AUTO_UPLOAD_KEY);
  current = stored ? { settings: DEFAULT_AUTO, state: AUTO_OFF } : parseAuto(readKey(AUTO_UPLOAD_KEY));
  tell();
}
