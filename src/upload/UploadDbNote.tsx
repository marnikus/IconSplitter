// UploadDbNote.tsx — the row's note about the library database (2026-12-25): its finished files are in it, are not, or
// changed since; a click saves them (library/PackageNote.tsx). Nothing is worked out while the database does not answer.
import { rowSettings } from "../lib/upload/decorations";
import { useFileFollow } from "../library/filefollow";
import { useFilesNow } from "../library/filelinks";
import PackageNote from "../library/PackageNote";
import { usePackageNotes } from "../library/usePackageNotes";
import { useSavedPackage } from "../library/packagenotes";
import { uploadDbState } from "./dbstate";
import { useDbTexts } from "./dbtexts";
import type { UploadRowPresentation } from "./UploadRow";
import type { UploadApi } from "./useUpload";
import type { UploadRow } from "./types";
import { useUploadNames } from "./uploadnamestore";

export default function UploadDbNote({ row, a, ids = "upload" }: { row: UploadRow; a: UploadRowPresentation; ids?: string }) {
  const id = row.source.id, saved = useSavedPackage(id), names = useUploadNames(), files = useFilesNow(id), why = useFileFollow().failed.get(id)?.reason;
  if (saved === undefined) return null;
  const state = uploadDbState({ row, saved, settings: rowSettings(a.defaults, id, a.overrides, a.applied), uploadName: names[id] ?? null, files });
  return <PackageNote id={id} testid={`${ids}-db-${id}`} state={state} saved={saved} onSave={() => a.saveToDb([id])} why={state === "out" ? why : undefined} />;
}

/** Shows nothing: keeps the notes and the texts true while the tab is open, without redrawing the panel. */
export function UploadDbWatch({ g, active }: { g: UploadApi; active: boolean }) {
  const on = active && g.rootName !== "";
  usePackageNotes(on);
  useDbTexts(g.rows, g.dispatch, on);
  return null;
}
