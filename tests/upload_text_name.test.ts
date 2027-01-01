// @vitest-environment happy-dom
// upload_text_name.test.ts — the file name a text gives by itself (2027-01-01, docs/current/sor/upload-auto-name.md; user:
// "as soon as the sheet or single artboard has metadata it should be renamed automatically to file name without … clicking").
import { beforeEach, describe, expect, it } from "vitest";
import { nameAfterText } from "../src/lib/upload/textname";
import { buildUploadName } from "../src/lib/upload/uploadname";
import { recordSiteUploadStatus, resetStockHistory } from "../src/stockupload/historystore";
import { appendStockUploadBatch, resetStockUploadBatches } from "../src/stockupload/batchhistorystore";
import { wasSent } from "../src/stockupload/sentitems";

const CUP = { title: "Hot coffee cup", description: "Steam rises from it" }, TEA = { title: "Green tea", description: "A leaf in a glass" };
const LONG = { title: "Fresh food line icon collection", description: `Apples ${"and bread ".repeat(9)}for menus` };
const name = (over: Partial<Parameters<typeof nameAfterText>[0]>) => nameAfterText({ given: null, before: [], text: CUP, sent: false, ...over });

describe("the name after a text", () => {
  it("none yet: made from title and description; no words, no name", () => {
    expect(name({})).toBe("Hot_coffee_cup_Steam_rises_from_it");
    expect(name({ text: { title: " ", description: "…" } })).toBeNull();
  });
  it("one made from the text it had follows the new text, also when a folder had cut it", () => {
    expect(name({ given: buildUploadName(TEA), before: [TEA] })).toBe("Hot_coffee_cup_Steam_rises_from_it");
    expect(name({ given: "Fresh_food_line_icon_collection_Apples_and_bread_and_bread_and", before: [LONG] })).toBe("Hot_coffee_cup_Steam_rises_from_it");
  });
  it("one the user typed stays, also when it is how the text begins; so does one nobody knows the text of", () => {
    for (const given of ["My_own_name", "Green_tea"]) expect(name({ given, before: [TEA] })).toBe(given);
    expect(name({ given: buildUploadName(TEA), before: [] })).toBe(buildUploadName(TEA));
  });
  it("one a stock already has stays: the stock's page and the submit robots know the files by it", () => {
    expect(name({ given: buildUploadName(TEA), before: [TEA], sent: true })).toBe(buildUploadName(TEA));
    expect(name({ sent: true })).toBe("Hot_coffee_cup_Steam_rises_from_it"); // it never had one
  });
});

describe("was it sent to a stock", () => {
  beforeEach(() => { localStorage.clear(); resetStockHistory(); resetStockUploadBatches(); });
  it("any upload that arrived counts, one that failed does not", () => {
    const status = (s: "uploaded" | "failed") => ({ status: s, formats: [], uploadedAt: "2026-12-30T10:00:00.000Z", error: null });
    recordSiteUploadStatus("a", "adobe-stock", status("uploaded"));
    recordSiteUploadStatus("b", "adobe-stock", status("failed"));
    appendStockUploadBatch({ id: "r-1", stockId: "rf123", stockName: "123RF", uploadedAt: "2026-12-30T10:00:00.000Z", uploadedCount: 1, failedCount: 0, cancelled: false, rootPath: "", files: [{ itemId: "c", fileName: "c.eps", format: "eps", relPath: null, fullPath: null }] });
    expect(["a", "b", "c", "d"].map(wasSent)).toEqual([true, false, true, false]);
  });
});
