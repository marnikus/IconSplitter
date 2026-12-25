// ArtboardDbNote.tsx — an artboard row's "✓ In DB / Not in DB · save / ↻ Changed · save to DB", and the click that saves
// it (2026-12-25, library/PackageNote.tsx). Nothing is said before the icons are loaded: without them every sheet would
// look changed.
import type { FinalArtboard } from "../lib/svgBuilder/artboards";
import PackageNote from "../library/PackageNote";
import { useSavedPackage } from "../library/packagenotes";
import SaveToDbButton from "../library/SaveToDbButton";
import { usePackageNotes } from "../library/usePackageNotes";
import { useUploadNames } from "../upload/uploadnamestore";
import { artboardDbState } from "./artboarddbstate";
import type { BuilderApi } from "./useSvgBuilder";

export default function ArtboardDbNote({ b, artboard }: { b: BuilderApi; artboard: FinalArtboard }) {
  const saved = useSavedPackage(artboard.id);
  useUploadNames(); // a file name given in another tab changes the answer
  if (b.discovery === null) return null;
  const state = artboardDbState({ artboard, artboards: b.artboards, templates: b.templates, assets: b.assets, saved });
  return <PackageNote id={artboard.id} testid={`builder-db-${artboard.id}`} state={state} saved={saved} onSave={() => b.actions.saveArtboardsToDb([artboard.id])} />;
}

/** Asks the database while the tab is the one shown and has its icons. */
export function BuilderDbWatch({ b, active }: { b: BuilderApi; active: boolean }) {
  usePackageNotes(active && b.discovery !== null);
  return null;
}

/** 🗄 Save to DB in the header: the checked artboards, else the open one — the ones ⇪ Export package takes. */
export function SaveSelectedToDb({ b }: { b: BuilderApi }) {
  const ids = b.artboardSel.checked.length > 0 ? b.artboardSel.checked : b.editingArtboardId !== null ? [b.editingArtboardId] : [];
  return <SaveToDbButton className="svg-btn" testid="builder-save-db" count={ids.length} what="artboard" disabled={b.busy !== null}
    onSave={() => b.actions.saveArtboardsToDb(ids)} />;
}
