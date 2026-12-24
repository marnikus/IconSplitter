// safestorage.ts — the ONE place the app reads and writes its saved state
// (settings, presets, histories, page states). Every store goes through these
// functions; what stands behind them is decided once, at the start
// (state/dbattach.ts, docs/current/sor/state-database.md):
//   * the library database (2026-12-24) — read once into memory, every change
//     sent to it at once (state/dbstorage.ts);
//   * else this browser's localStorage, for an app that was never connected to
//     a helper. It can throw in two ways — private browsing (no storage at all)
//     and a full quota. UI state is worth losing; a crash is not (RULE 13).

/** Reads and writes in the same moment; `set` may throw. */
export interface KeyStorage {
  get: (key: string) => string | null;
  set: (key: string, text: string) => void;
  remove: (key: string) => void;
  keys: () => string[];
}

const browser: KeyStorage = {
  get: (key) => localStorage.getItem(key),
  set: (key, text) => { localStorage.setItem(key, text); },
  remove: (key) => { localStorage.removeItem(key); },
  keys: () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? "").filter((k) => k !== ""),
};

let storage: KeyStorage = browser;
let held = false;

/** What stands behind the functions below from now on; null = this browser. */
export function setKeyStorage(next: KeyStorage | null): void {
  held = false;
  storage = next ?? browser;
}

/**
 * Until the storage is decided nothing may read: a store that loaded too early would show — and save — defaults
 * over the user's own settings. That must be a loud mistake of the program, never a silent one.
 */
export function holdKeyStorage(): void {
  held = true;
}

function decided(): KeyStorage {
  if (held) throw new Error("a store was read before the database was there (main.tsx loads the app after it)");
  return storage;
}

export function readKey(key: string): string | null {
  const at = decided();
  try {
    return at.get(key);
  } catch {
    return null;
  }
}

export type WriteOutcome = "ok" | "quota" | "unavailable";

/** A verified write that says WHY it failed: a full quota, or storage that is blocked / unreadable. */
export function writeKeyChecked(key: string, text: string): WriteOutcome {
  try {
    const at = decided();
    at.set(key, text);
    return at.get(key) === text ? "ok" : "unavailable";
  } catch (error) {
    return isQuota(error) ? "quota" : "unavailable";
  }
}

export function hasKey(key: string): boolean {
  return readKey(key) !== null;
}

export function removeKey(key: string): void {
  try { decided().remove(key); } catch { /* nothing more can be done */ }
}

/** Every stored key (the "storage is full" report). */
export function storedKeys(): string[] {
  try { return decided().keys(); } catch { return []; }
}

function isQuota(error: unknown): boolean {
  return error instanceof DOMException && (error.name === "QuotaExceededError" || error.name === "NS_ERROR_DOM_QUOTA_REACHED" || error.code === 22);
}

export function writeKey(key: string, text: string): void {
  try {
    decided().set(key, text);
  } catch {
    // nothing persists this run; the app keeps working in memory
  }
}

/** The same storage in the browser's own words, for code that takes a `Storage` (upload/journal.ts). */
export const appStorage = { getItem: readKey, setItem: writeKey, removeItem: removeKey };
