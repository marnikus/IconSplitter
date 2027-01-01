// artboarddbstate.ts — are the finished files the database has still what this artboard would make (2026-12-25,
// docs/current/sor/library-save-to-db.md)? The key written into the record when they were made (lib/svgBuilder/
// sheetstate.ts) is compared with the artboard's key now. A record without a key is older than the note: "changed" —
// saying "in DB" could be untrue.
// "Changed" is only what the USER changed in the sheet (2027-01-01, user: "the update icons to a new one asking to update the
// sheet artboard… make it now automatically"). A changed icon is the app's own work ("follows"); a removed one leaves the
// sheet "missing" it, and no save can help; an icon with another file time or id and the same drawing is no change at all.
// What the user changed is saved by itself too (2027-01-01, docs/current/sor/library-saves-itself.md): "saves", and "changed"
// only while that is stopped or did not work.
import { sanitizeUploadName } from "../lib/upload/uploadname";
import { cellsOn } from "../lib/svgBuilder/artboardcells";
import { artboardConfig, type FinalArtboard } from "../lib/svgBuilder/artboards";
import { deletedOn, openCells } from "../lib/svgBuilder/losticons";
import { DEFAULT_SEED, DEFAULT_SELECTION_RECIPE } from "../lib/svgBuilder/selection";
import { sheetMarkOf, sheetStateOf } from "../lib/svgBuilder/sheetstate";
import { artboardSheetJson } from "../lib/svgBuilder/sheetsync";
import type { SheetTemplate } from "../lib/svgBuilder/templates";
import type { BuilderIconAsset } from "../lib/svgBuilder/types";
import { editedProblem, type FileProblem } from "../lib/library/filelinks";
import { followState, isFollowed } from "../library/filefollow";
import type { FilesNow } from "../library/filelinks";
import type { PackageState } from "../library/PackageNote";
import type { SavedPackage } from "../library/packagenotes";
import { artboardWorkName } from "./actions/artboardrename";
import { wantedStemOf } from "./actions/sheetmake";
import { builderFormats } from "./formatstore";

export interface ArtboardDbArgs {
  artboard: FinalArtboard; artboards: readonly FinalArtboard[]; templates: readonly SheetTemplate[];
  assets: readonly BuilderIconAsset[]; saved: SavedPackage | null | undefined;
  /** What the database's links say of the files (library/filelinks.ts `filesNow`). */
  files: FilesNow | null;
}

interface Made { template: SheetTemplate; assets: readonly BuilderIconAsset[]; formats: object; name: string; key: string }
/** The rows on the screen are drawn again at every change in the builder; an artboard's key is made again only when something in it changed. */
const KEYS = new WeakMap<FinalArtboard, Made>();

function keyOf(p: ArtboardDbArgs, template: SheetTemplate): string {
  const formats = builderFormats(), name = wantedStemOf(p.artboard, artboardWorkName(p.artboard, p.artboards, p.templates)), had = KEYS.get(p.artboard);
  if (had !== undefined && had.template === template && had.assets === p.assets && had.formats === formats && had.name === name) return had.key;
  const key = sheetStateOf({ artboard: p.artboard, template, assets: p.assets, formats, name });
  KEYS.set(p.artboard, { template, assets: p.assets, formats, name, key });
  return key;
}

/** An icon of it was removed and no other one is in its place. */
const lacksIcon = (a: FinalArtboard, template: SheetTemplate): boolean => deletedOn(a).length > 0 || openCells(a, cellsOn(template, a)) > 0;

/** The files show the accepted text; a draft beside it is nothing to save. */
function sameWords({ metadata }: FinalArtboard, saved: SavedPackage): boolean {
  return metadata?.state !== "accepted" || (saved.metadata?.state === "accepted" && saved.metadata.fingerprint === metadata.fingerprint);
}

/** Look, icons, words, name and formats are those the files were made with: the key differs by an icon's file time or id alone. Captions name the icons: then only the key counts. */
function sameButIcons(p: ArtboardDbArgs, template: SheetTemplate, saved: SavedPackage): boolean {
  if (saved.sheetMark === undefined || artboardConfig(template, p.artboard).grid.captions) return false;
  const wanted = wantedStemOf(p.artboard, artboardWorkName(p.artboard, p.artboards, p.templates));
  return saved.name !== null && sanitizeUploadName(saved.name) === sanitizeUploadName(wanted) && sameWords(p.artboard, saved)
    && saved.sheetMark === sheetMarkOf(artboardSheetJson(p.artboard, template, { assets: [], seed: DEFAULT_SEED, recipe: DEFAULT_SELECTION_RECIPE }), builderFormats());
}

/** The files against the sheet, its drawings aside; null = whether those are the ones of today is not known yet. */
function ownState(p: ArtboardDbArgs, template: SheetTemplate, saved: SavedPackage): PackageState | null {
  if (saved.sheetState !== keyOf(p, template)) {
    if (p.files === "other" || !sameButIcons(p, template, saved)) return "changed";
    if (p.files === null) return null;
  }
  return saved.eps ? "in" : "no-eps";
}

/** What the app does not count: as if it saved nothing by itself. */
function plainState(p: ArtboardDbArgs): PackageState | null {
  if (p.saved === undefined) return null;
  const template = p.templates.find((t) => t.id === p.artboard.templateId);
  if (template !== undefined && lacksIcon(p.artboard, template)) return "missing";
  if (p.saved === null) return "out";
  if (p.files === "itself") return "follows";
  return template === undefined ? "changed" : ownState(p, template, p.saved);
}

/** A finished sheet that is not what its files were made from any more, and what it is now; null = it is, or it never was finished. */
export function sheetEdit(p: ArtboardDbArgs): FileProblem | null {
  const state = plainState(p), template = p.templates.find((t) => t.id === p.artboard.templateId);
  if (state !== "changed" && state !== "no-eps") return null;
  return editedProblem(p.artboard.id, "sheet", { name: p.saved?.name ?? p.artboard.name, made: template === undefined ? "" : keyOf(p, template) });
}

/** null = the database has not answered: nothing is said. */
export function artboardDbState(p: ArtboardDbArgs): PackageState | null {
  const edit = sheetEdit(p), follow = followState();
  return edit !== null && !follow.stopped && isFollowed(edit, follow) ? "saves" : plainState(p);
}
