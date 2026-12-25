// artboarddbstate.ts — are the finished files the database has still what this artboard would make (2026-12-25,
// docs/current/sor/library-save-to-db.md)? The key written into the record when they were made (lib/svgBuilder/
// sheetstate.ts) is compared with the artboard's key now. A record without a key is older than the note: "changed" —
// saying "in DB" could be untrue.
import type { FinalArtboard } from "../lib/svgBuilder/artboards";
import { sheetStateOf } from "../lib/svgBuilder/sheetstate";
import type { SheetTemplate } from "../lib/svgBuilder/templates";
import type { BuilderIconAsset } from "../lib/svgBuilder/types";
import type { PackageState } from "../library/PackageNote";
import type { SavedPackage } from "../library/packagenotes";
import { artboardWorkName } from "./actions/artboardrename";
import { wantedStemOf } from "./actions/sheetmake";
import { builderFormats } from "./formatstore";

export interface ArtboardDbArgs {
  artboard: FinalArtboard; artboards: readonly FinalArtboard[]; templates: readonly SheetTemplate[];
  assets: readonly BuilderIconAsset[]; saved: SavedPackage | null | undefined;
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

/** null = the database has not answered: nothing is said. */
export function artboardDbState(p: ArtboardDbArgs): PackageState | null {
  if (p.saved === undefined) return null;
  if (p.saved === null) return "out";
  const template = p.templates.find((t) => t.id === p.artboard.templateId);
  if (template === undefined || p.saved.sheetState !== keyOf(p, template)) return "changed";
  return p.saved.eps ? "in" : "no-eps";
}
