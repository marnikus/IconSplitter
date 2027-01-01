// dbchanged.ts — the Package filter's "Changed" in SVG to upload (2026-12-30, user: "add filter by status - changed";
// docs/current/sor/list-changed-filter.md): the rows whose database note says "↻ Changed · save to DB" — the same answer
// the note gives (upload/editedicons.ts `rowDbState`, UploadDbNote.tsx; what the app saves by itself is not listed). "↻ No EPS" is not "changed". The test is made
// only while "Changed" is picked, and again when the database answers, a name is given or a setting moves.
import { useMemo } from "react";
import { pickedOf } from "../lib/multifilter";
import { rowSettings } from "../lib/upload/decorations";
import { filesNow, useLinksTurn } from "../library/filelinks";
import { useSavedPackages } from "../library/packagenotes";
import { rowDbState } from "./editedicons";
import type { UploadModel } from "./statemodel";
import type { UploadListFilter, UploadRow } from "./types";
import { useUploadNames } from "./uploadnamestore";

/** Is "Changed" one of the picked statuses (inverted too: "everything but Changed" asks the same)? */
export const picksChanged = (status: UploadListFilter["status"]): boolean => pickedOf(status, "all").includes("changed");

type Settings = Pick<UploadModel, "defaults" | "overrides" | "applied">;

/** undefined while "Changed" is not picked: then no row's note is worked out for the list. */
export function useDbChangedTest(model: Settings & { filter: UploadListFilter }): ((row: UploadRow) => boolean) | undefined {
  const saved = useSavedPackages(), names = useUploadNames(), turn = useLinksTurn(), on = picksChanged(model.filter.status);
  const { defaults, overrides, applied } = model;
  return useMemo(() => {
    if (!on) return undefined;
    return (row: UploadRow) => {
      const id = row.source.id, settings = rowSettings(defaults, id, overrides, applied);
      return rowDbState({ row, saved: saved === null ? undefined : saved.get(id) ?? null, settings, uploadName: names[id] ?? null, files: filesNow(id) }) === "changed";
    };
  }, [on, saved, names, turn, defaults, overrides, applied]); // eslint-disable-line react-hooks/exhaustive-deps -- `turn`: filesNow reads the store
}
