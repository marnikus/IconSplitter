// library/filework.ts — ↻ Update and 🗑 Remove of finished files that are not of the icon as it is now (2026-12-26,
// docs/current/sor/library-file-links.md). Both change the database's finished files alone: the icon's decision, its badges,
// its names and the upload history are untouched. A removal is one undoable step; the files made again before an update stay
// in the database's own history (🕘). One piece of work at a time, for both tabs.
import { useSyncExternalStore } from "react";
import { isRecord } from "../lib/isrecord";
import { putPackages, restoreRemoved } from "../lib/library/client";
import { markRunning, runningKeys } from "../lib/runbusy";
import { log } from "../log/logstore";
import { getAppState } from "../state/appstore";
import type { HistoryActions } from "../state/HistoryProvider";
import { loadBridgeConfig } from "../upload/configstore";
import { readFilesUpdate } from "../upload/filesupdate";
import { packagesRemoved, packagesSaved } from "./packagenotes";
import { saveItems, type SaveOutcome } from "./saveitems";

export type Say = (msg: string, err?: boolean) => void;
export interface FileWork { done: number; total: number }
const KEY = "file-links";
/** Files made at once: the work is on the page's own thread. */
const LANES = 4;

let work: FileWork | null = null, abort: AbortController | null = null;
const listeners = new Set<() => void>();
function setWork(next: FileWork | null): void {
  work = next;
  markRunning(KEY, next !== null); // no reload of the page meanwhile
  for (const fn of [...listeners]) fn();
}
export const useFileWork = (): FileWork | null => useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => work, () => null);
export const stopFileWork = (): void => { abort?.abort(); };

const count = (n: number): string => `${n} finished file${n === 1 ? "" : "s"}`;

/** An upload reads these very files, an export or a save may be making them: neither is disturbed. */
function busyWith(): string | null {
  if (work !== null) return "Finished files are being updated — wait, or stop it first";
  const running = runningKeys();
  if (running.includes("stock-upload")) return "An upload is running — wait until it ends; nothing was changed";
  return running.includes("upload") ? "An export or a save to the database is running in SVG to upload — wait until it ends; nothing was changed" : null;
}

function updateLine(out: SaveOutcome, reasons: readonly string[], stopped: boolean): string {
  const why = out.failed === 0 ? "" : ` · ${out.failed} could not be updated and stayed as ${out.failed === 1 ? "it was" : "they were"}: ${[...new Set(reasons)].slice(0, 2).join("; ")}`;
  return `${stopped ? "Stopped — updated" : "Updated"} ${count(out.saved.length)} from the current drawing — badges, texts and names are kept${why}`;
}

/** Makes these files again from their icons as they are now. */
export async function updateFiles(ids: readonly string[], say: Say): Promise<void> {
  const busy = busyWith();
  if (busy !== null || ids.length === 0) { if (busy !== null) say(busy, true); return; }
  const mine = new AbortController(), reasons: string[] = [];
  abort = mine;
  setWork({ done: 0, total: ids.length });
  try {
    const { make, slow } = await readFilesUpdate(ids, mine.signal);
    const step = (_id: string, reason: string | null) => { if (reason !== null) reasons.push(reason); setWork({ done: (work?.done ?? 0) + 1, total: ids.length }); };
    const out = await saveItems({ ids, lanes: slow ? 1 : LANES, signal: mine.signal, make, step });
    const line = updateLine(out, reasons, mine.signal.aborted);
    log({ level: out.failed > 0 ? "warn" : "info", feature: "library", action: "files-updated", detail: line });
    say(line, out.failed > 0);
  } catch (error) {
    say(`Nothing was updated — ${error instanceof Error ? error.message : "the database does not answer"}`, true);
  } finally {
    abort = null;
    setWork(null);
  }
}

/** Takes these finished files out of the database, as one undoable step. */
export async function removeFiles(ids: readonly string[], io: { say: Say; hist: Pick<HistoryActions, "push"> }): Promise<boolean> {
  const busy = busyWith();
  if (busy !== null || ids.length === 0) { if (busy !== null) io.say(busy, true); return false; }
  const reason = await takeOut(ids);
  if (reason !== null) { io.say(`Nothing was removed — ${reason}`, true); return false; }
  io.hist.push({ type: "libraryFiles", label: `Remove ${count(ids.length)} from the database`, origin: getAppState().tab, ids: [...ids], before: { back: [...ids] }, after: { removed: [...ids] } });
  const line = `Removed ${count(ids.length)} from the database — the icon${ids.length === 1 ? "" : "s"} and the files in your folders stay (Undo brings ${ids.length === 1 ? "it" : "them"} back)`;
  log({ feature: "library", action: "files-removed", detail: line });
  io.say(line);
  return true;
}

/** null = done, else why not. */
async function takeOut(ids: readonly string[]): Promise<string | null> {
  const got = await putPackages([], ids, loadBridgeConfig().url);
  if (!got.ok) return got.reason;
  packagesRemoved(ids);
  return null;
}

const idsIn = (value: unknown): string[] | null => (Array.isArray(value) && value.length > 0 && value.every((id) => typeof id === "string") ? value : null);

/** One side of a "libraryFiles" history entry (RULE 13: what comes from the store is checked). */
export async function applyLibraryFiles(value: unknown): Promise<boolean> {
  const back = isRecord(value) ? idsIn(value.back) : null, removed = isRecord(value) ? idsIn(value.removed) : null;
  if (removed !== null) return (await takeOut(removed)) === null;
  if (back === null) return false;
  const got = await restoreRemoved([], back, loadBridgeConfig().url);
  if (!got.ok || got.value.packages.length === 0) return false;
  packagesSaved(got.value.packages);
  return true;
}
