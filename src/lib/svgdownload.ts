// svgdownload.ts — Generate SVG "Download" (2026-12-05, user): which files the
// checked rows hand over and under which names. Each row gives its SHOWN SVG
// version and its chosen AI source image — the user ticks which of the two —
// and everything goes flat into one folder. A name taken earlier in the batch
// or already in the folder gets the next free " (2)", " (3)" … name (compared
// case-blind, as Windows does), so a download never overwrites a file
// (RULE 23). Pure.

export type DownloadKind = "svg" | "ai";

/** The two types, in the order a row's files are saved. */
export const DOWNLOAD_KINDS: readonly DownloadKind[] = ["svg", "ai"];

/** One checked row: its shown SVG (null before the first one) and its chosen AI image (null: the database keeps none), root-relative. */
export interface DownloadItem { id: string; svg: string | null; ai: string | null }

export interface DownloadFile { id: string; kind: DownloadKind; from: string; name: string }

export interface DownloadPlan {
  files: DownloadFile[];
  /** Checked rows. */
  rows: number;
  /** Rows with no SVG yet, while SVGs were asked for. */
  noSvg: number;
}

/** The last segment of a root-relative path. */
export function fileNameOf(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** `name`, or the first " (N)" form of it not in `taken` (lower-case names). */
export function freeName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name.toLowerCase())) return name;
  const dot = name.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  for (let n = 2; ; n++) {
    const next = `${stem} (${n})${ext}`;
    if (!taken.has(next.toLowerCase())) return next;
  }
}

/** The files to save, named, for the ticked `kinds`; `existing` = names already in the folder. */
export function planDownload(items: readonly DownloadItem[], kinds: readonly DownloadKind[], existing: Iterable<string>): DownloadPlan {
  const taken = new Set([...existing].map((n) => n.toLowerCase()));
  const files: DownloadFile[] = [];
  let noSvg = 0;
  for (const item of items) {
    for (const kind of DOWNLOAD_KINDS.filter((k) => kinds.includes(k))) {
      const from = kind === "svg" ? item.svg : item.ai;
      if (from === null || from === "") { if (kind === "svg") noSvg += 1; continue; }
      const name = freeName(fileNameOf(from), taken);
      taken.add(name.toLowerCase());
      files.push({ id: item.id, kind, from, name });
    }
  }
  return { files, rows: items.length, noSvg };
}
