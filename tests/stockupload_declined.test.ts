// Files Adobe did not accept, matched with the upload history: which upload a
// name belongs to, what the mark says, that it survives saving, and the numbers.

import { describe, expect, it } from "vitest";
import { parseStockUploadBatch, type StockUploadBatch } from "../src/lib/stockupload/batchhistory";
import { declinedByItem, declineStats, markDeclined, type DeclinedFile } from "../src/lib/stockupload/declined";
import { declineWords } from "../src/lib/stockupload/declinereasons";

const AT = "2026-12-23T12:00:00.000Z";
const batch = (id: string, day: string, names: string[], stockId = "adobe-stock"): StockUploadBatch => ({
  id, stockId, stockName: stockId === "adobe-stock" ? "Adobe Stock" : "Shutterstock", uploadedAt: `${day}T10:00:00.000Z`, uploadedCount: names.length, failedCount: 0, cancelled: false, rootPath: "",
  files: names.map((fileName) => ({ itemId: `id-${fileName.replace(/^\d{4}-|\.\w+$/g, "")}`, fileName, format: "eps", relPath: null, fullPath: null })),
});
const file = (name: string, day: string | null = "2026-12-20", cause: number | null = 8, id = `9${name.length}${name.charCodeAt(0)}0000`): DeclinedFile =>
  ({ id, name, date: day === null ? null : `${day}T10:20:00.000Z`, cause, label: "Similar content in our collection" });
const marked = (batches: readonly StockUploadBatch[]) => batches.flatMap((b) => b.files.filter((f) => f.declined).map((f) => `${b.id}/${f.fileName}`));

describe("matching with the upload history", () => {
  const history = [batch("a", "2026-12-01", ["0001-star.eps", "moon.eps"]), batch("s", "2026-12-20", ["star.eps"], "shutterstock"), batch("b", "2026-12-20", ["star.eps", "sun.eps"])];

  it("marks the upload nearest in time, whatever number stood before the name, and never another stock's", () => {
    const out = markDeclined(history, "adobe-stock", [file("0044-Star.EPS", "2026-12-20")], AT);
    expect(marked(out.batches)).toEqual(["b/star.eps"]);
    expect(marked(markDeclined(history, "adobe-stock", [file("star.eps", "2026-12-02")], AT).batches)).toEqual(["a/0001-star.eps"]);
    expect(marked(markDeclined(history, "adobe-stock", [file("star.eps", null)], AT).batches)).toEqual(["b/star.eps"]); // no date: the last upload
    expect(out).toMatchObject({ found: 1, missing: [] });
  });

  it("finds a file by its name without the ending only when the full name is not there", () => {
    expect(marked(markDeclined(history, "adobe-stock", [file("sun.jpg")], AT).batches)).toEqual(["b/sun.eps"]);
  });

  it("names what the history does not know", () => {
    const out = markDeclined(history, "adobe-stock", [file("by-hand.eps"), file("moon.eps")], AT);
    expect(out).toMatchObject({ found: 1, missing: ["by-hand.eps"] });
  });

  it("checked again: the same answer changes nothing, another reason replaces the old one", () => {
    const once = markDeclined(history, "adobe-stock", [file("sun.eps")], AT).batches;
    const again = markDeclined(once, "adobe-stock", [file("sun.eps")], "2027-01-01T00:00:00.000Z");
    expect(again.batches).toBe(once);
    expect(again.found).toBe(1);
    const other = markDeclined(once, "adobe-stock", [file("sun.eps", "2026-12-20", 9)], AT).batches;
    expect(other[2].files[1].declined?.cause).toBe(9);
  });

  it("survives saving; a damaged mark is dropped, not the run it stands in", () => {
    const out = markDeclined(history, "adobe-stock", [file("sun.eps")], AT).batches[2];
    expect(parseStockUploadBatch(JSON.parse(JSON.stringify(out)))).toEqual(out);
    const bad = { ...out, files: out.files.map((f) => ({ ...f, declined: { cause: "x" } })) };
    expect(parseStockUploadBatch(JSON.parse(JSON.stringify(bad)))?.files.map((f) => f.declined)).toEqual([undefined, undefined]);
  });
});

describe("what is shown", () => {
  it("says in short what kind of reason it was", () => {
    const short = (cause: number | null, label = "Adobe's words") => declineWords({ cause, label });
    expect(short(8)).toBe("Too similar");
    expect(short(9)).toBe("Technical: quality");
    expect(short(16)).toBe("Technical: out of focus");
    expect(short(37)).toBe("AI mark missing");
    expect(short(4)).toBe("Intellectual property");
    expect(short(2)).toBe("Look or commercial appeal");
    expect(short(999)).toBe("Adobe's words"); // a reason Adobe adds later
    expect(short(null, "")).toBe("No reason given");
  });

  it("counts uploaded and declined files of one stock, the most frequent reason first", () => {
    let b: readonly StockUploadBatch[] = [batch("a", "2026-12-01", ["a.eps", "b.eps", "c.eps", "d.eps"]), batch("s", "2026-12-01", ["a.eps"], "shutterstock")];
    b = markDeclined(b, "adobe-stock", [file("a.eps", null, 9, "91000"), file("b.eps", null, 8, "92000"), file("c.eps", null, 8, "93000")], AT).batches;
    expect(declineStats(b, "adobe-stock")).toEqual({ uploaded: 4, declined: 3, reasons: [{ label: "Too similar", count: 2 }, { label: "Technical: quality", count: 1 }] });
    expect(declineStats(b, "shutterstock")).toEqual({ uploaded: 1, declined: 0, reasons: [] });
  });

  it("an image counts as declined until it is uploaded to that stock again", () => {
    const first = markDeclined([batch("a", "2026-12-01", ["star.eps", "sun.eps"])], "adobe-stock", [file("star.eps", null), file("sun.eps", null)], AT).batches;
    const later = [...first, batch("s", "2026-12-05", ["sun.eps"], "shutterstock"), batch("b", "2026-12-06", ["star.eps"])];
    expect([...declinedByItem(later).keys()]).toEqual(["id-sun"]);
    expect(declinedByItem(later).get("id-sun")).toMatchObject({ stockName: "Adobe Stock", mark: { cause: 8 } });
  });
});
