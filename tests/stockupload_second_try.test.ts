// @vitest-environment happy-dom
// Files 123RF lists under "Upload unsuccessful" (user, 2026-12-30: "marks as files for second attempt to upload next time and
// do not include them to the uploaded files"): they leave the uploaded files and lose the stock's badge, the next upload takes
// them first, and when 123RF finishes one by itself after all, the mark is taken back — so nothing goes there twice.

import { beforeEach, describe, expect, it } from "vitest";
import type { AdobeEnd, AdobeLeft } from "../src/lib/stockupload/adobewebclient";
import { parseStockUploadBatch, type StockUploadBatch } from "../src/lib/stockupload/batchhistory";
import { cameLater, putBack, secondTries, setAside } from "../src/lib/stockupload/secondtry";
import { assignNamedBadge, badgesOf, EMPTY_ROW_BADGES, ensureHardcodedBadges } from "../src/lib/upload/rowbadge";
import { getStockUploadBatches, replaceStockUploadBatches, resetStockUploadBatches } from "../src/stockupload/batchhistorystore";
import { getStockHistory, recordSiteUploadStatus, resetStockHistory } from "../src/stockupload/historystore";
import { applySecondTry, firstFor, secondTryOf, secondTryWords } from "../src/stockupload/secondtrymarks";
import { getRowBadgeState, setRowBadgeState } from "../src/upload/rowbadgestore";

const AT = "2026-12-30T11:00:00.000Z", WHY = "Vector is in process queue now.";
const RF = new Set(["123rf"]);
/** One run with an EPS and a JPG of every icon. */
const batch = (id: string, hour: number, icons: string[], stockId = "123rf"): StockUploadBatch => ({
  id, stockId, stockName: stockId === "123rf" ? "123RF" : "Adobe Stock", uploadedAt: `2026-12-30T${String(hour).padStart(2, "0")}:00:00.000Z`,
  uploadedCount: icons.length * 2, failedCount: 0, cancelled: false, rootPath: "",
  files: icons.flatMap((name) => (["eps", "jpg"] as const).map((ext) => ({ itemId: `id-${name}`, fileName: `${name}.${ext}`, format: ext === "eps" ? "eps" as const : "raster" as const, relPath: null, fullPath: null }))),
});
const names = (b: StockUploadBatch) => [...new Set(b.files.map((f) => f.itemId))];
const aside = (batches: readonly StockUploadBatch[], ...files: string[]) => setAside(batches, RF, files.map((name) => ({ name, why: WHY })), AT);
const waiting = (batches: readonly StockUploadBatch[]) => secondTries(batches).map((t) => [t.itemId, t.stockId, t.times]);

describe("set aside in the upload history", () => {
  const history = [batch("a", 8, ["star", "moon"]), batch("s", 9, ["star", "sun"], "adobe-stock"), batch("b", 10, ["star", "sun", "St._Valentine_icons"])];

  it("takes the whole icon out of the uploaded files of its last run there, whatever number stands before the name", () => {
    const out = aside(history, "0007-Star");
    expect(out.batches.map(names)).toEqual([["id-star", "id-moon"], ["id-star", "id-sun"], ["id-sun", "id-St._Valentine_icons"]]);
    expect([out.batches[2].uploadedCount, out.batches[2].files.length, out.batches[2].failedCount]).toEqual([4, 4, 0]);
    expect(out.batches[2].secondTry?.map((f) => [f.fileName, f.why, f.at])).toEqual([["star.eps", WHY, AT], ["star.jpg", WHY, AT]]);
    expect(out.items).toEqual([{ itemId: "id-star", stockId: "123rf", stockName: "123RF", why: WHY }]);
    expect(waiting(out.batches)).toEqual([["id-star", "123rf", 1]]);
  });

  it("a dot in a name is no ending: 123RF shows names without one", () => {
    expect(aside(history, "0003-St._Valentine_icons").items.map((i) => i.itemId)).toEqual(["id-St._Valentine_icons"]);
  });

  it("told again, it changes nothing; a name nobody uploaded from here is said", () => {
    const once = aside(history, "star").batches, again = aside(once, "star.eps", "by-hand");
    expect(again.batches).toBe(once);
    expect([again.items.map((i) => i.itemId), again.missing]).toEqual([["id-star"], ["by-hand"]]);
  });

  it("is over once the icon went there again, and counts how often it was unsuccessful", () => {
    const once = aside(history, "star").batches, sent = [...once, batch("c", 12, ["star"])];
    expect(waiting(sent)).toEqual([]);
    expect(waiting([...once, batch("d", 12, ["star"], "adobe-stock")])).toEqual([["id-star", "123rf", 1]]); // another stock does not count
    expect(waiting(aside(sent, "star").batches)).toEqual([["id-star", "123rf", 2]]);
  });

  it("goes back to the uploaded files when it came after all", () => {
    const back = putBack(aside(history, "star").batches, [{ itemId: "id-star", stockId: "123rf" }]);
    expect([names(back[2]).sort(), back[2].uploadedCount, back[2].secondTry, waiting(back)]).toEqual([["id-St._Valentine_icons", "id-star", "id-sun"], 6, undefined, []]);
  });

  it("survives saving; a damaged mark is dropped, not the run it stands in", () => {
    const out = aside(history, "star").batches[2];
    expect(parseStockUploadBatch(JSON.parse(JSON.stringify(out)))).toEqual(out);
    const read = parseStockUploadBatch(JSON.parse(JSON.stringify({ ...out, secondTry: [{ ...out.secondTry![0], at: "x" }, out.secondTry![1], 5] })));
    expect([read?.uploadedCount, read?.secondTry?.map((f) => f.fileName)]).toEqual([4, ["star.jpg"]]);
    expect(parseStockUploadBatch(JSON.parse(JSON.stringify({ ...out, secondTry: "x" })))?.secondTry).toBeUndefined();
  });
});

describe("did they come after all? Draft shows no names, so it goes by exact numbers", () => {
  const marked = secondTries(aside([batch("b", 10, ["star", "sun"])], "star", "sun").batches);
  const left = (n: number, name = ""): AdobeLeft[] => Array.from({ length: n }, (_, i) => ({ id: `late:${i}`, name, reason: "", away: true }));
  const came = (run: Partial<Parameters<typeof cameLater>[0]>, named: string[] = []) => cameLater({ submitted: 0, inNew: 0, due: 0, stuck: [], ...run }, marked, new Set(named)).map((t) => t.itemId);

  it("all of them, or those the list does not name any more", () => {
    expect(came({ submitted: 2 })).toEqual(["id-star", "id-sun"]);
    expect(came({ submitted: 1, inNew: 1 })).toEqual(["id-star", "id-sun"]);
    expect(came({ submitted: 7, due: 5 })).toEqual(["id-star", "id-sun"]);
    expect(came({ submitted: 1, stuck: left(1, "sun") }, ["id-sun"])).toEqual(["id-star"]);
    expect(came({ submitted: 6, due: 5, stuck: left(1) })).toEqual(["id-star", "id-sun"]); // one of the five new ones is late
  });

  it("those of an earlier upload the list still names did not come, and are no loss of this one", () => {
    const back = (run: Partial<Parameters<typeof cameLater>[0]>, ...older: string[]) => cameLater({ submitted: 0, inNew: 0, due: 0, stuck: [], ...run }, marked, new Set(), new Set(older)).map((t) => t.itemId);
    expect(back({ submitted: 6, due: 5 }, "id-sun")).toEqual(["id-star"]);
    expect(back({ submitted: 5, due: 5, stuck: left(1) }, "id-sun")).toEqual(["id-star"]);
    expect(back({ submitted: 5, due: 5 }, "id-star", "id-sun")).toEqual([]);
  });

  it("not, when the numbers do not say so", () => {
    expect(came({})).toEqual([]);
    expect(came({ submitted: 1 })).toEqual([]); // which of the two?
    expect(came({ submitted: 3 })).toEqual([]); // a file from elsewhere
    expect(came({ submitted: 2, due: null })).toEqual([]);
    expect(came({ submitted: 2, inNew: null })).toEqual([]);
    expect(came({ submitted: 0, stuck: left(2) }, ["id-star", "id-sun"])).toEqual([]);
  });
});

describe("after a submit run", () => {
  const bad = (name: string, unsuccessful: AdobeLeft["unsuccessful"] = "queue"): AdobeLeft => ({ id: `ftp:${name}`, name, reason: `123RF: “${WHY}”`, away: true, unsuccessful });
  const end = (patch: Partial<AdobeEnd> = {}): AdobeEnd =>
    ({ ok: true, code: "", reason: "", submitted: 0, shortened: 0, submits: 1, tried: null, unsure: 0, stuck: [], trial: false, steps: null, inNew: 0, due: 0, ...patch });
  const badges = (id: string) => badgesOf(getRowBadgeState(), id);

  beforeEach(() => {
    localStorage.clear();
    resetStockUploadBatches();
    resetStockHistory();
    replaceStockUploadBatches([batch("b", 10, ["star", "sun", "moon"])]);
    let state = ensureHardcodedBadges(EMPTY_ROW_BADGES);
    for (const id of ["id-star", "id-sun", "id-moon"]) {
      state = assignNamedBadge(assignNamedBadge(state, id, "123RF", "123rf"), id, "Adobe Stock", "adobe-stock");
      recordSiteUploadStatus(id, "123rf", { status: "uploaded", formats: ["eps", "raster"], uploadedAt: AT, error: null });
    }
    setRowBadgeState(state);
  });

  it("the unsuccessful ones lose the badge of 123RF only, and are not among the uploaded files", () => {
    const got = applySecondTry(end({ submitted: 1, due: 3, stuck: [bad("0001-star"), bad("0002-sun", "refused")] }));
    expect(got).toEqual({ marked: 2, back: 0, missing: [], queued: 1 });
    expect([badges("id-star"), badges("id-sun"), badges("id-moon").sort()]).toEqual([["adobe-stock"], ["adobe-stock"], ["123rf", "adobe-stock"]]);
    expect(names(getStockUploadBatches()[0])).toEqual(["id-moon"]);
    expect([getStockHistory()["id-star"]["123rf"].status, getStockHistory()["id-moon"]["123rf"].status]).toEqual(["failed", "uploaded"]);
    expect([[...firstFor("123rf")], [...firstFor("adobe-stock")]]).toEqual([["id-star", "id-sun"], []]);
    expect(secondTryOf("id-star", getRowBadgeState())).toMatchObject({ stockName: "123RF", times: 1 });
  });

  it("a file of an earlier upload that nobody told of is marked now; one that was marked and went there again is not", () => {
    const old = (name: string) => ({ name, why: `123RF: “${WHY}”`, unsuccessful: "queue" as const });
    expect(applySecondTry(end({ submitted: 48, due: 48, leftover: [old("0001-star"), old("by-hand")] }))).toEqual({ marked: 1, back: 0, missing: [], queued: 1 });
    expect([badges("id-star"), names(getStockUploadBatches()[0])]).toEqual([["adobe-stock"], ["id-sun", "id-moon"]]);
    expect(applySecondTry(end({ submitted: 3, due: 3, leftover: [old("0001-star")] }))).toBeNull(); // known already
    replaceStockUploadBatches([...getStockUploadBatches(), batch("c", 12, ["star"])]);
    setRowBadgeState(assignNamedBadge(getRowBadgeState(), "id-star", "123RF", "123rf"));
    expect(applySecondTry(end({ submitted: 1, due: 1, leftover: [old("0001-star")] }))).toBeNull(); // its first copy: the second one was sent to review
    expect([badges("id-star").includes("123rf"), names(getStockUploadBatches()[1])]).toEqual([true, ["id-star"]]);
  });

  it("the badge put back on by hand ends it: the user knows better", () => {
    applySecondTry(end({ submitted: 2, due: 3, stuck: [bad("star")] }));
    setRowBadgeState(assignNamedBadge(getRowBadgeState(), "id-star", "123RF", "123rf"));
    expect(secondTryOf("id-star", getRowBadgeState())).toBeNull();
  });

  it("they came by themselves until the next submit: uploaded after all, with their badge", () => {
    applySecondTry(end({ submitted: 1, due: 3, stuck: [bad("star"), bad("sun")] }));
    expect(applySecondTry(end({ submitted: 1, stuck: [bad("sun")] }))).toEqual({ marked: 1, back: 1, missing: [], queued: 1 });
    expect([badges("id-star").includes("123rf"), badges("id-sun").includes("123rf")]).toEqual([true, false]);
    expect(names(getStockUploadBatches()[0]).sort()).toEqual(["id-moon", "id-star"]);
    expect(getStockHistory()["id-star"]["123rf"]).toMatchObject({ status: "uploaded", error: null });
    expect([...firstFor("123rf")]).toEqual(["id-sun"]);
  });

  it("a test run marks nothing; a run that stopped marks what 123RF had named by then, and takes no mark back", () => {
    expect(applySecondTry(end({ trial: true, stuck: [bad("star")] }))).toBeNull();
    expect(names(getStockUploadBatches()[0])).toHaveLength(3);
    applySecondTry(end({ ok: false, stuck: [bad("star", "refused")] }));
    expect(applySecondTry(end({ ok: false, submitted: 1 }))).toBeNull();
    expect([...firstFor("123rf")]).toEqual(["id-star"]);
  });

  it("only the first time goes before the others: a file 123RF always refuses must not take every upload", () => {
    applySecondTry(end({ due: 3, submitted: 2, stuck: [bad("star", "refused")] }));
    replaceStockUploadBatches([...getStockUploadBatches(), batch("c", 12, ["star"])]);
    applySecondTry(end({ due: 1, stuck: [bad("star", "refused")] }));
    expect([secondTryOf("id-star", getRowBadgeState())?.times, [...firstFor("123rf")]]).toEqual([2, []]);
  });

  it("says it in words", () => {
    expect(secondTryWords(null, "123RF")).toBeNull();
    expect(secondTryWords({ marked: 2, back: 0, missing: [], queued: 0 }, "123RF")).toBe("↻ 2 icons are marked for a second attempt: they are not counted as uploaded to 123RF, and the next upload takes them again.");
    expect(secondTryWords({ marked: 1, back: 1, missing: ["by-hand"], queued: 1 }, "123RF")).toMatch(
      /^↻ 1 icon is marked .* 123RF may still finish it by itself: press ✔ 123RF submit once more before the next upload.* 1 icon marked before came after all.* Not uploaded from here, so not marked: by-hand\.$/);
  });
});
