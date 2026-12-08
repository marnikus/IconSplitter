// stockupload_name_gate.test.ts — a package whose files still carry the WORKING
// name is never uploaded (2026-12-08, user: "not renamed files can not be
// uploaded: give a warning and reject uploading it on any stock"). A stock site
// must get `Hot_morning_coffee_cup_icon.jpg`, never `coffee_03_v3.jpg`. Such a
// row is left out of the run and named in the confirmation; a selection of only
// such rows does not start.
import { describe, expect, it } from "vitest";
import { itemWorkName, isRenamedForUpload, NOT_RENAMED_ERROR, splitByName, withSkippedNotRenamed } from "../src/lib/stockupload/namegate";
import type { StockUploadPlan } from "../src/lib/stockupload/plan";
import type { ExportedItem } from "../src/lib/stockupload/types";

function item(id: string, stem: string, record: { workName?: string; base?: string }): ExportedItem {
  return {
    id, stem, exportDir: `${id}/export`, recordPath: `${id}/export/export.json`, files: {}, missingRecorded: [],
    record: { workName: record.workName, pair: { id, base: record.base ?? "", suffix: "", dir: id } },
  } as unknown as ExportedItem;
}

const RENAMED = item("a", "Hot_morning_coffee_cup_icon", { workName: "coffee_03_v3" });
const PLAIN = item("b", "coffee_03_v3", { workName: "coffee_03_v3" });
/** An older record with no workName: the working name is the pair's own. */
const OLD_PLAIN = item("c", "fog", { base: "fog_AI" });
const OLD_RENAMED = item("d", "Fog_over_the_hills", { base: "fog_AI" });
const SHEET = item("e", "icon-sheet_10_icons_v1", { workName: "icon-sheet_10_icons_v1" });

const plan = (rows: number): StockUploadPlan => ({ selectedRows: Array.from({ length: rows }, () => ({})), preflightErrors: [], warnings: [] }) as unknown as StockUploadPlan;

describe("renamed for upload?", () => {
  it("the files carry another name than the working one", () => {
    expect([RENAMED, PLAIN, OLD_PLAIN, OLD_RENAMED, SHEET].map(isRenamedForUpload)).toEqual([true, false, false, true, false]);
    expect(itemWorkName(OLD_PLAIN)).toBe("fog");
  });

  it("the checked rows split into the ones that may go and the ones left out", () => {
    const gate = splitByName([RENAMED, PLAIN, OLD_RENAMED, SHEET], ["a", "b", "d", "e", "gone"]);
    expect(gate.uploadable).toEqual(["a", "d"]);
    expect(gate.skipped).toEqual([{ itemId: "b", stem: "coffee_03_v3" }, { itemId: "e", stem: "icon-sheet_10_icons_v1" }]);
  });

  it("the plan names them; a run of only not-renamed rows may not start, on any stock", () => {
    const skipped = [{ itemId: "b", stem: "coffee_03_v3" }];
    expect(withSkippedNotRenamed(plan(2), [])).toEqual(plan(2));
    const some = withSkippedNotRenamed(plan(2), skipped);
    expect(some.skippedNotRenamed).toEqual(skipped);
    expect(some.preflightErrors).toEqual([]);
    expect(withSkippedNotRenamed(plan(0), skipped).preflightErrors).toEqual([NOT_RENAMED_ERROR]);
    expect(NOT_RENAMED_ERROR).toMatch(/Rename for upload/);
  });
});
