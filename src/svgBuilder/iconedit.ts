// iconedit.ts — editing an icon right from the artboard (2026-11-15) with the
// Generate SVG tab's editor. Finish writes the icon's SVG as ONE undo step of
// type `builderSvgEdit`; undo / redo write the other side back. On 📁 Folders it
// goes into the builder's own folder (Generate SVG's writer, `writeSvgMarkup`);
// on 🗄 Database into the database (2026-12-27, library/iconredraw.ts) — the one
// thing the builder saves of an icon. The mounted builder lends its folder and
// its icons, redraws the sheet and says what happened.
import type { DirHandleLike } from "../lib/fs";
import type { NewEntry } from "../state/HistoryProvider";
import { getAppState } from "../state/appstore";
import { saveEditedIcon, type EditedIcon } from "../library/iconredraw";
import { writeSvgMarkup } from "../svg/svgedit";
import { onDatabase } from "./sheetworld";

export interface IconEditSide { svgPath: string; markup: string }
interface Binding {
  root: () => DirHandleLike | null;
  written: (svgPath: string, markup: string) => void;
  /** The library's icon at this place; null = it left. */
  icon: (svgPath: string) => EditedIcon | null;
  say: (line: string, bad?: boolean) => void;
}

let live: Binding | null = null;

export function bindBuilderSvgEdit(b: Binding): () => void {
  live = b;
  return () => { if (live === b) live = null; };
}

async function intoDatabase(b: Binding, { svgPath, markup }: IconEditSide): Promise<boolean> {
  const icon = b.icon(svgPath);
  const reason = icon === null ? "this icon is no longer in the library" : await saveEditedIcon(icon, markup);
  b.say(reason === null ? `“${icon?.label}” is saved in the database` : `The edited icon was not saved in the database — ${reason}`, reason !== null);
  return reason === null;
}

async function intoFolder(b: Binding, { svgPath, markup }: IconEditSide): Promise<boolean> {
  const root = b.root();
  if (root === null) return false;
  try { await writeSvgMarkup(root, svgPath, markup); } catch { return false; }
  b.written(svgPath, markup);
  return true;
}

/** False when it could not be written. */
const write = async (side: IconEditSide): Promise<boolean> => (live === null ? false : (onDatabase() ? intoDatabase : intoFolder)(live, side));

export interface SaveIconEditArgs {
  id: string; svgPath: string; label: string; before: string; after: string;
  push: (entry: NewEntry) => void;
}

/** Finish: one write, one history entry; false (nothing recorded) when unchanged or not written. */
export async function saveIconEdit(a: SaveIconEditArgs): Promise<boolean> {
  if (a.before === a.after || !(await write({ svgPath: a.svgPath, markup: a.after }))) return false;
  recordIconEdit(a);
  return true;
}

/** "Save changes after edit": the icon's file is written and the sheet redrawn; nothing is recorded yet. */
export const autosaveIconEdit = (svgPath: string, markup: string): Promise<boolean> => write({ svgPath, markup });

/** One history entry for an icon edit that is written already (an autosaved session). */
export function recordIconEdit(a: SaveIconEditArgs): void {
  if (a.before === a.after) return;
  a.push({ type: "builderSvgEdit", label: `Edit icon ${a.label}`, origin: getAppState().tab, ids: [a.id],
    before: { svgPath: a.svgPath, markup: a.before }, after: { svgPath: a.svgPath, markup: a.after } });
}

function sideOf(value: unknown): IconEditSide | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  return typeof v.svgPath === "string" && typeof v.markup === "string" ? { svgPath: v.svgPath, markup: v.markup } : null;
}

/** Undo / redo: write that side's text back; false when it cannot be written. */
export async function applyBuilderSvgEdit(value: unknown): Promise<boolean> {
  const side = sideOf(value);
  return side !== null && write(side);
}
