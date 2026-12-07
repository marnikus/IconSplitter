// stemfit.ts — the ONE rule for "a file name this folder can really hold"
// (2026-12-08, user: "the folder and file exist… after export it says Failed: A
// requested file or directory could not be found at the time an operation was
// processed"). Windows allows 259 characters for a whole path; the browser never
// tells the app how long the folder's own path is, and it writes `<name>` through
// a temporary `<name>.crswap` twin, 7 characters longer. So the DISK is asked,
// with the longest name any export writer makes for a stem: `<stem>.jpeg.crswap`.
//
// The writers of an export package fit their stem here FIRST — the "SVG to
// upload" export (exportplan), the rename of a package (renameexport), and the
// SVG builder export for an upload file name (sheetexport; its own
// `<sheet>_v<N>` working name is written as it is, with no disk call, by that
// tab's export speed contract). None of them makes a longer name than the
// probe: the commit's temporary file is `tmpNameOf`, a short name that does not
// grow with the stem (it used to be `<stem>.<ext>.tmp`, 3 characters past the
// probe, so a name that had been fitted could not be exported again). A write
// that is refused all the same is explained by `writeRefusal` in both tabs.

import type { DirHandleLike } from "../fs";
import { sha256HexText } from "./hash";
import { shrinkUploadNameToBudget } from "./uploadname";

/** What the browser adds to a name while it writes it. */
const TWIN = ".crswap";
/** The longest tail a writer puts behind a stem: the longest artifact extension, written through its twin. */
const LONGEST_TAIL = `.jpeg${TWIN}`;
/** A working name short enough to be trusted without asking the disk (the app's own `<sheet>_v<N>` names in the app's own folders). */
const SAFE_STEM = 48;
const LAST_RESORT = "sheet";
/** A name any reachable folder can hold — it tells "this name is too long" from "this folder is gone". */
const SHORT_PROBE = `_p${TWIN}`;

export interface StemFitOptions {
  /** Ask the disk about a SHORT working name too: a pair folder can sit anywhere, however deep (the SVG builder trusts its own short names — no disk call). */
  probeWorkName?: boolean;
  /** The name when not even a shortened working name fits (`sheet` for a sheet). */
  lastResort?: string;
}

/** True when `name` can be created in `dir` right now; the probe file is removed again. */
async function canCreate(dir: DirHandleLike, name: string): Promise<boolean> {
  try {
    await dir.getFileHandle(name, { create: true });
  } catch {
    return false;
  }
  try { await dir.removeEntry?.(name); } catch { /* a probe that stays is an empty file with the browser's own temporary name */ }
  return true;
}

const canHoldStem = (dir: DirHandleLike, stem: string): Promise<boolean> => canCreate(dir, `${stem}${LONGEST_TAIL}`);

/** `from` made shorter one whole word at a time until the folder can hold it — null when not even its first word fits. */
async function stepDown(dir: DirHandleLike, from: string): Promise<string | null> {
  let cur = from;
  while (cur.includes("_")) {
    const shorter = shrinkUploadNameToBudget(cur, cur.length - 1);
    if (shorter === "" || shorter === cur) return null;
    if (await canHoldStem(dir, shorter)) return shorter;
    cur = shorter;
  }
  return null;
}

/**
 * Fits `desired` to what `dir` can hold (Windows' path limit, a deep `export/`
 * folder), stepping down word by word so no partial word is ever kept. Falls
 * back to the working name, shortened the same way when it has to be.
 */
export async function fitStemToDir(dir: DirHandleLike, desired: string, workName: string, opts: StemFitOptions = {}): Promise<string> {
  if (desired === "" || desired === workName) return fitWorkName(dir, workName, opts.probeWorkName === true, opts);
  if (await canHoldStem(dir, desired)) return desired;
  return (await stepDown(dir, desired)) ?? fitWorkName(dir, workName, true, opts);
}

/**
 * The working name itself, when the folder can hold it; else shorter at word boundaries; else the last resort
 * (2026-12-01: a hand-made folder with a long name made even the fallback name too long, and the export failed).
 */
async function fitWorkName(dir: DirHandleLike, workName: string, probeShort: boolean, opts: StemFitOptions): Promise<string> {
  if (!probeShort && workName.length <= SAFE_STEM) return workName;
  if (await canHoldStem(dir, workName)) return workName;
  return (await stepDown(dir, workName)) ?? opts.lastResort ?? LAST_RESORT;
}

/**
 * The commit's temporary file for `name`: its own per final name (two files of a
 * package commit side by side), the same on every run (a leftover is overwritten
 * by the next commit), and SHORT — it never needs more room than the file itself.
 */
export async function tmpNameOf(name: string): Promise<string> {
  return `_${(await sha256HexText(name)).slice(0, 8)}.tmp`;
}

/**
 * Why a write of `name` was refused, in the user's words. The browser answers a
 * path past Windows' limit with "A requested file or directory could not be
 * found", which names neither the file nor the reason — and the folder is right
 * there. The disk is asked instead of guessing: `probe` (the longest name the
 * write makes) is tried with its twin; when it fits, something else refused the
 * write and its own message stays; when not even a short name can be made the
 * folder is the problem; otherwise the name is too long for this folder.
 */
export async function writeRefusal(dir: DirHandleLike, error: unknown, name: string, probe: string = name): Promise<Error> {
  const original = error instanceof Error ? error : new Error("the file could not be written");
  if (await canCreate(dir, `${probe}${TWIN}`)) return original;
  if (!(await canCreate(dir, SHORT_PROBE))) {
    return new Error(`the export folder cannot be written: it was moved or removed, or its own path is at Windows' 260-character limit (${original.message})`);
  }
  return new Error(`“${name}” cannot be written here: its path would pass Windows' 260-character limit. Use a shorter upload file name or move the folder higher.`);
}
