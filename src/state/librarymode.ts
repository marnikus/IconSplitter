// librarymode.ts — the global "where the library lives" switch (2026-12-18,
// docs/current/sor/library-db.md): "folder" — the app reads and writes the
// opened folders, as always (the default) — or "database" — the helper-owned
// SQLite library, and no folder is read or written (2026-12-28,
// database-without-folders.md). Stored per browser; anything but "database" reads as folder,
// so a new or cleared browser is on the method that needs nothing extra.
import { useSyncExternalStore } from "react";
import { readKey, writeKey } from "./safestorage";

export type LibraryMode = "folder" | "database";
export const LIBRARY_MODE_KEY = "iconSplitter.libraryMode.v1";

const listeners = new Set<() => void>();

export function libraryMode(): LibraryMode {
  return readKey(LIBRARY_MODE_KEY) === "database" ? "database" : "folder";
}

export function setLibraryMode(mode: LibraryMode): void {
  writeKey(LIBRARY_MODE_KEY, mode);
  for (const listener of [...listeners]) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useLibraryMode(): LibraryMode {
  return useSyncExternalStore(subscribe, libraryMode, libraryMode);
}
