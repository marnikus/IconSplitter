// namegate.ts — the Upload tab never sends a package whose files still carry the
// WORKING name (2026-12-08, user: "not renamed files can not be uploaded: give a
// warning and reject uploading it on any stock"). A stock site must receive the
// upload file name (`Hot_morning_coffee_cup_icon.jpg`), never the app's own
// `coffee_03_v3.jpg`. Like a row with empty metadata (metadatagate.ts), such a
// row is left out of the run and named in the confirmation, and a selection of
// only such rows does not start. Pure.

import { stemOf } from "../upload/export";
import type { StockUploadPlan } from "./plan";
import type { ExportedItem } from "./types";

/** A checked row left out of the run because it was not renamed for upload. */
export interface SkippedNotRenamed {
  itemId: string;
  stem: string;
}

export const NOT_RENAMED_ERROR =
  "None of the selected rows is renamed for upload — their files still carry the working name. Use ✎ Rename for upload first.";

/** The app's own name of a package: its recorded working name, else its pair's, else the files' stem. */
export function itemWorkName(item: ExportedItem): string {
  if (item.workName && item.workName !== "") return item.workName;
  if (item.record.workName && item.record.workName !== "") return item.record.workName;
  if (item.record.pair.base !== "") return stemOf(item.record.pair.base);
  return item.stem;
}

/** True when the files carry an upload name — anything but the working name. */
export function isRenamedForUpload(item: ExportedItem): boolean {
  return item.stem !== "" && item.stem !== itemWorkName(item);
}

/** The checked rows that may be uploaded, and the ones left out because they were not renamed. */
export function splitByName(
  items: readonly ExportedItem[], checkedIds: readonly string[],
): { uploadable: string[]; skipped: SkippedNotRenamed[] } {
  const byId = new Map(items.map((item) => [item.id, item]));
  const uploadable: string[] = [];
  const skipped: SkippedNotRenamed[] = [];
  for (const id of checkedIds) {
    const item = byId.get(id);
    if (item === undefined) continue;
    if (isRenamedForUpload(item)) uploadable.push(id);
    else skipped.push({ itemId: id, stem: item.stem });
  }
  return { uploadable, skipped };
}

/** The plan with its left-out rows named; a run of only not-renamed rows may not start. */
export function withSkippedNotRenamed(plan: StockUploadPlan, skipped: readonly SkippedNotRenamed[]): StockUploadPlan {
  if (skipped.length === 0) return plan;
  const none = plan.selectedRows.length === 0;
  return { ...plan, skippedNotRenamed: [...skipped], preflightErrors: none ? [NOT_RENAMED_ERROR] : plan.preflightErrors };
}
