// listsaved.ts — was the last save of the builder's lists refused? (2026-12-08,
// user: "after restart it is gone"). The lists of templates and final artboards
// live in the browser; a save the browser refuses (storage full or blocked) used
// to be swallowed, and the loss showed only after a restart. The stores report
// every save here; the Final artboards list shows the problem until a save of
// that list works again.
import { useSyncExternalStore } from "react";
import type { RoomedWrite } from "../state/storagebudget";

type ListName = "artboards" | "templates";

const problems = new Map<ListName, string>();
const listeners = new Set<() => void>();
let text: string | null = null;

const WHY = { quota: "the browser's storage for this app is full", unavailable: "the browser blocked its storage" } as const;

/**
 * One save's outcome; true when localStorage stored it. Since the lists also go to the browser's database
 * (listbackup.ts), a refused localStorage save is a problem only when `kept` — the database's answer — is false too.
 */
export function noteListSave(list: ListName, count: number, write: RoomedWrite, kept?: Promise<boolean>): boolean {
  if (write.ok || kept === undefined) return settle(list, count, write);
  void kept.then((ok) => settle(list, count, ok ? { ok: true, freed: [], reason: null } : write)); // said only when the database refused it too
  return false;
}

function settle(list: ListName, count: number, write: RoomedWrite): boolean {
  const before = text;
  if (write.ok) problems.delete(list);
  else problems.set(list, `The list of ${count} ${list} could not be saved — ${WHY[write.reason ?? "unavailable"]}`);
  text = problems.size === 0 ? null
    : `${[...problems.values()].join(" · ")}. What you change now is lost at the next restart; the sheets' own files are untouched — 🗂 Register reads them back.`;
  if (text !== before) for (const l of listeners) l();
  return write.ok;
}

/** What to tell the user, or null when both lists are saved. */
export const listSaveProblem = (): string | null => text;

export function useListSaveProblem(): string | null {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, listSaveProblem, listSaveProblem);
}

/** Tests only. */
export function resetListSaveProblem(): void {
  problems.clear();
  text = null;
}
