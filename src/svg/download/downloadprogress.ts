// downloadprogress.ts — the bar behind Generate SVG "Download" (2026-12-05): how
// many files are saved, the one being saved, and — once it ends — the summary
// that stays until its ✕ (RULE 27): saved, unreadable, rows with no SVG yet,
// and the folder they went to. One slot per tab (lib/processslot).

import type { ProcessStatus } from "../../lib/processprogress";
import { createSlotMap, publishProcess, type ProcessSlot } from "../../lib/processslot";

export interface DownloadProgress {
  id: string;
  done: number;
  total: number;
  status: ProcessStatus;
  /** The file being saved now (its name, never a path). */
  current: string;
  saved: number;
  /** Files that could not be read or written. */
  failed: number;
  /** Selected rows with no SVG yet, while SVGs were asked for. */
  noSvg: number;
  /** Where the files go: the folder's full path, else its name. */
  where: string;
}

const slotOf = createSlotMap<DownloadProgress>();

export function downloadSlot(owner: object): ProcessSlot<DownloadProgress> {
  return slotOf(owner);
}

/** Only the bar's ✕ clears it (or the next download). */
export function clearDownload(owner: object): void {
  publishProcess(downloadSlot(owner), null);
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function downloadTitle(p: DownloadProgress): string {
  if (p.status === "running") return `Downloading ${plural(p.total, "file", "files")}`;
  if (p.status === "cancelled") return "Download cancelled";
  if (p.status === "failed") return "Download stopped with an error";
  return "Download complete";
}

/** The file being saved while it runs; the summary once it ended. */
export function downloadDetail(p: DownloadProgress): string {
  if (p.status === "running") return p.current === "" ? `Saving to ${p.where}…` : p.current;
  const parts = [`${plural(p.saved, "file", "files")} saved to ${p.where}`];
  if (p.failed > 0) parts.push(`${p.failed} could not be read or written`);
  if (p.noSvg > 0) parts.push(`${plural(p.noSvg, "row has", "rows have")} no SVG yet`);
  return parts.join(" · ");
}
