// shortcutkeys.ts — which key a shortcut means, whatever keyboard layout is on (2026-12-04 for the edit mode; for the
// app's Undo and Redo since 2027-01-01: on a Russian layout Ctrl+Z did nothing anywhere in the app).

/**
 * The key's letter for the shortcuts (2026-12-04): on a non-Latin layout (the
 * E key types "у" on a Russian one) the PHYSICAL key's Latin letter, so E,
 * Ctrl+Z, Ctrl+A … work whatever layout is on. Latin layouts keep their own key.
 */
export function layoutKey(e: { key: string; code?: string; shiftKey?: boolean }): string {
  const m = /^Key([A-Z])$/.exec(e.code ?? "");
  if (m === null || e.key.length !== 1 || e.key.charCodeAt(0) < 128) return e.key;
  return e.shiftKey === true ? m[1] : m[1].toLowerCase();
}

/**
 * What a key asks of the timeline. A held Ctrl+Z AUTO-REPEATS: those repeats
 * are ignored (2026-11-06) — one press is one step, like the Undo button;
 * otherwise a slightly long press also undid the earlier selection steps and
 * the list jumped to the rows they put back.
 */
export function historyKeyOf(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "shiftKey" | "repeat"> & { code?: string }): "undo" | "redo" | "ignore" | null {
  if (!(e.ctrlKey || e.metaKey)) return null;
  const key = layoutKey(e).toLowerCase();
  const dir = key === "z" ? (e.shiftKey ? "redo" : "undo") : key === "y" ? "redo" : null;
  if (dir === null) return null;
  return e.repeat ? "ignore" : dir;
}
