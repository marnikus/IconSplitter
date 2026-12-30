// databaseparts.ts — the previews of Generate SVG on 🗄 Database do what they do on 📁 Folders (2026-12-30,
// docs/current/sor/library-db-icon-parts.md; user: "after import I expected to see exactly the same previews with selecting
// variants, the same functionality but inside the DB"): another AI source is chosen, 🗑 takes the shown version out, 📋 Paste
// writes over what a preview shows. The database keeps what was there, so Undo names the change's line in its journal.
// The rows follow the database's news (databaselist.ts); no folder is read or written.
import { blobToDataUrl } from "../lib/dom";
import type { DirHandleLike } from "../lib/fs";
import { choosePicture, parsePartUndo, replacePicture, takeOutPicture, takeOutVersion, undoChange, type PartChange } from "../lib/library/iconparts";
import type { LibraryAnswer } from "../lib/library/client";
import { mainImageOf } from "../lib/svgimgreg";
import { baseRowId } from "../lib/svgstyles";
import { announceLibraryChanged } from "../library/news";
import { keptPicture, picturePaths } from "../library/svgroot";
import { log } from "../log/logstore";
import { bumpSideThumb } from "../selection/thumbs";
import { getAppState } from "../state/appstore";
import type { HistoryActions } from "../state/HistoryProvider";
import { loadBridgeConfig } from "../upload/configstore";
import { clipboardPng, clipboardSvg } from "./clipboardread";
import type { PasteSide } from "./pasteoverwrite";
import { previewTargetOf } from "./rowmodel";
import { saveSvgEdits } from "./svgedit";
import { readSvgText } from "./svgfiles";
import type { SvgRow } from "./types";
import type { VersionKind } from "./versionremove";

/** What the mounted panel lends. */
export interface Panel { root: () => DirHandleLike | null; push: HistoryActions["push"]; say: (msg: string, err?: boolean) => void }

const base = (): string => loadBridgeConfig().url;
const news = (id: string): void => announceLibraryChanged({ saved: [id], removed: [] });
const redraw = (picture: string): void => { for (const path of picturePaths(picture)) bumpSideThumb(path); };

/** The icon left the database (declined, removed): nothing of it can be changed. */
const AWAY = "This icon was taken out of the database — ✓ brings it back first";
const isAway = (row: SvgRow): boolean => row.meta === null || row.meta.review !== "approved";

/** A change that was saved: the rows follow, one Undo step names it. */
function changed(p: Panel, row: SvgRow, change: { seq: number; label: string; action: string; picture?: string }): void {
  const id = row.source.id, { seq, label, picture } = change, side = picture === undefined ? { seq } : { seq, picture };
  if (picture !== undefined) redraw(picture);
  news(id);
  log({ feature: "svg", action: change.action, ids: { source: id }, detail: `${label} in the database` });
  p.push({ type: "iconParts", label, origin: getAppState().tab, ids: [id], before: { ...side, back: true }, after: { ...side, back: false } });
}

/** A click on another AI source. */
export async function chooseInDatabase(p: Pick<Panel, "say">, row: SvgRow, version: number | null): Promise<void> {
  if (isAway(row)) return p.say(AWAY, true);
  const id = row.source.id, out = await choosePicture(id, version, base());
  if (!out.ok) return p.say(`The choice for ${row.source.name} could not be saved — ${out.reason}`, true);
  news(id);
  log({ feature: "svg", action: "image-main", ids: { source: id }, detail: version === null ? "chose the original in the database" : `chose v${version} in the database` });
  p.say(version === null ? "AI source: the original is the main one" : `AI source: v${version} is the main one`);
}

/** The version shown when `version` leaves: the newest other one, as on 📁 Folders. Null: it is not the shown one, or there is no other. */
function inItsPlace(row: SvgRow, version: number): number | null {
  if (previewTargetOf(row)?.version !== version) return null;
  const others = (row.meta?.versions ?? []).filter((v) => v.version !== version && v.status === "generated" && v.validation.ok).map((v) => v.version);
  return others.length === 0 ? null : Math.max(...others);
}

function takeOut(row: SvgRow, kind: VersionKind, version: number): Promise<LibraryAnswer<PartChange>> {
  const id = row.source.id;
  if (kind === "svg") return takeOutVersion(id, version, inItsPlace(row, version), base());
  const file = row.meta?.imageVersions.find((v) => v.version === version)?.file ?? "";
  return takeOutPicture(id, keptPicture([id], file)?.path ?? file, base());
}

/** 🗑 in a preview's corner. */
export async function removeInDatabase(p: Panel, row: SvgRow, what: { kind: VersionKind; version: number }): Promise<void> {
  if (isAway(row)) return p.say(AWAY, true);
  const { kind, version } = what, out = await takeOut(row, kind, version);
  if (!out.ok) return p.say(`Version not removed — ${out.reason}`, true);
  const label = `Remove ${kind === "svg" ? "SVG" : "AI source"} v${version} of ${row.source.name}`;
  if (out.value.seq !== null) changed(p, row, { seq: out.value.seq, label, action: "version-removed" });
  p.say(`${label} — Undo brings it back`);
}

/** SVG code over the shown drawing: the icon's drawing under the same version, as an edit saves it. */
async function pasteSvg(p: Panel, row: SvgRow): Promise<void> {
  const target = previewTargetOf(row), root = p.root(), before = target === null || root === null ? null : await readSvgText(root, target.svgPath);
  if (target === null || before === null) return p.say("this preview has no drawing to paste over", true);
  const got = await clipboardSvg();
  if (got.blob === null) return p.say(got.why ?? "the clipboard is empty", true);
  const after = await got.blob.text(), what = `${row.source.name} SVG v${target.version}`;
  if (after === before) return p.say("The clipboard holds this very drawing — nothing changed");
  const saved = await saveSvgEdits([{ id: row.source.id, svgPath: target.svgPath, before, after }], `Pasted over ${what}`);
  if (saved === 0) return p.say("Not pasted — the database did not take the drawing", true);
  p.say(`Pasted over ${what} — Undo brings the old one back`);
}

/** The AI picture a preview shows, and the icon that has it: the base preview's belongs to the base icon. */
function pictureShown(row: SvgRow, side: PasteSide): { id: string; path: string } | null {
  const id = row.source.id;
  return side === "base" ? keptPicture([baseRowId(id), id], row.baseAiPath ?? "") : keptPicture([id], mainImageOf(row.meta, row.source.relPath));
}

async function pastePicture(p: Panel, row: SvgRow, side: PasteSide): Promise<void> {
  const shown = pictureShown(row, side);
  if (shown === null) return p.say("this preview has no picture to paste over", true);
  const got = await clipboardPng();
  if (got.blob === null) return p.say(got.why ?? "the clipboard is empty", true);
  const url = await blobToDataUrl(got.blob), out = await replacePicture(shown.id, shown.path, url.slice(url.indexOf(",") + 1), base());
  if (!out.ok) return p.say(`Not pasted — ${out.reason}`, true);
  if (out.value.seq === null) return p.say("The clipboard holds this very picture — nothing changed");
  const label = `Pasted over the ${side === "base" ? "Base · Stroke" : "AI source"} picture of ${row.source.name}`;
  changed(p, row, { seq: out.value.seq, label, action: "picture-pasted", picture: shown.path });
  p.say(`${label} — Undo brings the old one back`);
}

/** 📋 Paste in a preview's corner. */
export async function pasteInDatabase(p: Panel, row: SvgRow, side: PasteSide): Promise<void> {
  if (isAway(row)) return p.say(AWAY, true);
  return side === "svg" ? pasteSvg(p, row) : pastePicture(p, row, side);
}

/** Undo / Redo of a removed version or a pasted picture. False = the database refused: nothing changed. */
export async function applyIconParts(value: unknown): Promise<boolean> {
  const step = parsePartUndo(value);
  if (step === null) return false;
  const out = await undoChange(step.seq, step.back, base());
  if (!out.ok) return false;
  if (step.picture !== undefined) redraw(step.picture);
  news(out.value.id);
  return true;
}
