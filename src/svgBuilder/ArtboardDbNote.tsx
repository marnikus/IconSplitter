// ArtboardDbNote.tsx — an artboard row's "✓ In DB / Not in DB · save / ↻ Changed · save to DB", and the click that saves
// it (2026-12-25, library/PackageNote.tsx). Nothing is said before the icons are loaded: without them every sheet would
// look changed. Only on 🗄 Database (2026-12-26, sheetworld.ts): the finished files there belong to ITS artboards — the
// artboard with the same id on 📁 Folders may have other drawings, and would be saved over them.
import type { FinalArtboard } from "../lib/svgBuilder/artboards";
import { useFilesNow } from "../library/filelinks";
import { useFileFollow } from "../library/filefollow";
import PackageNote from "../library/PackageNote";
import { useSavedPackage } from "../library/packagenotes";
import SaveToDbButton from "../library/SaveToDbButton";
import { usePackageNotes } from "../library/usePackageNotes";
import { useUploadNames } from "../upload/uploadnamestore";
import { artboardDbState } from "./artboarddbstate";
import type { BuilderApi } from "./useSvgBuilder";

/** Opens the sheet and brings it on the screen: the list is far below it. */
function showSheet(b: BuilderApi, id: string): void {
  b.actions.openArtboard(id);
  document.querySelector('[data-testid="builder-stage"]')?.scrollIntoView?.({ block: "center" });
}

export default function ArtboardDbNote({ b, artboard }: { b: BuilderApi; artboard: FinalArtboard }) {
  const saved = useSavedPackage(artboard.id), files = useFilesNow(artboard.id), why = useFileFollow().failed.get(artboard.id)?.reason;
  useUploadNames(); // a file name given in another tab changes the answer
  if (b.discovery === null || b.libraryRepo === null) return null;
  const state = artboardDbState({ artboard, artboards: b.artboards, templates: b.templates, assets: b.assets, saved, files });
  return <PackageNote id={artboard.id} testid={`builder-db-${artboard.id}`} state={state} saved={saved} onSave={() => b.actions.saveArtboardsToDb([artboard.id])} onRebuild={() => showSheet(b, artboard.id)} why={state === "changed" ? why : undefined} />;
}

/** Asks the database while the tab is the one shown and has its icons. */
export function BuilderDbWatch({ b, active }: { b: BuilderApi; active: boolean }) {
  usePackageNotes(active && b.libraryRepo !== null);
  return null;
}

/** 🗄 Save to DB in the header: the checked artboards, else the open one — the ones ⇪ Export package takes. */
export function SaveSelectedToDb({ b }: { b: BuilderApi }) {
  if (b.libraryRepo === null) return null;
  const ids = b.artboardSel.checked.length > 0 ? b.artboardSel.checked : b.editingArtboardId !== null ? [b.editingArtboardId] : [];
  return <SaveToDbButton className="svg-btn" testid="builder-save-db" count={ids.length} what="artboard" disabled={b.busy !== null}
    onSave={() => b.actions.saveArtboardsToDb(ids)} />;
}
