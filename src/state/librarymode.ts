// librarymode.ts — the global "where the library lives" switch (2026-12-18,
// docs/current/sor/library-db.md): "folder" — the app reads and writes the
// opened folders, as always (the default) — or "database" — the helper-owned
// SQLite library. Stored per browser; anything but "database" reads as folder,
// so a new or cleared browser is on the method that needs nothing extra.
import { useSyncExternalStore } from "react";
import { readKey, writeKey } from "./safestorage";

export type LibraryMode = "folder" | "database";
export const LIBRARY_MODE_KEY = "iconSplitter.libraryMode.v1";

const listeners = new Set<() => void>();

export function libraryMode(): LibraryMode {
  return readKey(LIBRARY_MODE_KEY) === "database" ? "database" : "folder";
}

/** Why the app itself changed the mode ("" after the user's own click) — shown beside the switch. */
let reason = "";
export const libraryModeReason = (): string => reason;

export function setLibraryMode(mode: LibraryMode, why = ""): void {
  writeKey(LIBRARY_MODE_KEY, mode);
  reason = why;
  for (const listener of [...listeners]) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * A folder the user opens is always worked from (2026-12-22, user: "it not let me use folders"): on Database the
 * app goes to Folders by itself and says so. The database keeps everything it holds.
 */
export function workFromFolder(name: string): void {
  if (libraryMode() === "folder") return;
  setLibraryMode("folder", `Switched to 📁 Folders — you opened “${name}”. The database is kept: 🗄 Database goes back to it.`);
}

export function useLibraryMode(): LibraryMode {
  return useSyncExternalStore(subscribe, libraryMode, libraryMode);
}
