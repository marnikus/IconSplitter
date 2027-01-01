// artboardchanged.ts — "↻ Changed only" of the Final artboards (2026-12-30, user: "add filter by status - changed";
// docs/current/sor/list-changed-filter.md): does an artboard's database note say "↻ Changed · save to DB"? The same
// answer as the note (ArtboardDbNote.tsx → artboarddbstate.ts), read from the store without a hook, so the list, its
// header checkbox and the gestures (rowchecks.ts) agree. Known on 🗄 Database only, once the icons are loaded; on
// 📁 Folders no artboard is changed and the box finds none ("↻ No EPS" is not "changed" either).
import type { FinalArtboard } from "../lib/svgBuilder/artboards";
import { filesNow } from "../library/filelinks";
import { savedPackageOf } from "../library/packagenotes";
import { artboardDbState } from "./artboarddbstate";
import type { BuilderModel } from "./model";

export type ChangedView = Pick<BuilderModel, "templates" | "artboards"> & Partial<Pick<BuilderModel, "discovery" | "libraryRepo">>;

/** Is the database note's answer known here at all (🗄 Database, icons loaded)? */
export const knowsDbState = (m: ChangedView): boolean => m.discovery != null && m.libraryRepo != null;

export function isArtboardChanged(m: ChangedView, artboard: FinalArtboard): boolean {
  if (m.discovery == null || m.libraryRepo == null) return false;
  const saved = savedPackageOf(artboard.id);
  return artboardDbState({ artboard, artboards: m.artboards, templates: m.templates, assets: m.discovery.assets, saved, files: filesNow(artboard.id) }) === "changed";
}
