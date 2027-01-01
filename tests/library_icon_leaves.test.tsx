// @vitest-environment happy-dom
// library_icon_leaves.test.tsx — an icon is declined or removed on 🗄 Database (2026-12-28,
// docs/current/sor/library-icon-leaves.md; user: "the single artboard that includes only this icon should be removed from the
// DB as well. If a sheet contains only removed and declined icons it should be removed also… this incomplete sheet is no
// longer valid and waits until the user edits and fills all cells"). The real database code answers (helpers/statedb.ts).
import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { boardIds, boardsNow, db, decide, iconsOf, packages, press, q, reopen, rowOf, sentFiles, sheetApp, text, until } from "./helpers/sheetapp";
import { settle, waitUntil } from "./helpers/quiet";

vi.mock("../src/batch/store", async (importOriginal) => ({ ...await importOriginal<typeof import("../src/batch/store")>(), saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) }));
sheetApp();

describe("🗑 or ✕ on an icon", () => {
  it("a sheet of only this icon leaves the database and the list; one with others stays, waits, and is said once; Undo brings all of it back", async () => {
    await press("builder-artboard-both");
    await waitUntil(() => q("builder-cell-decline-1") !== null, "its icons are on the stage");
    await press("builder-cell-decline-1"); // “bread”
    await waitUntil(() => q("builder-artboard-lone") === null, "the sheet of only this icon left the list");
    expect([await boardIds(), await packages()]).toEqual([["both", "other"], ["both"]]);
    expect(text("sheet-notice-title")).toBe("The icon left its sheets");
    expect(text("sheet-notice-detail")).toBe("“both” has an empty cell now: fill it in the SVG builder, before that it goes to no stock · “lone” had no other icon and was removed from the database — Undo brings everything back");
    expect(text("builder-artboard-deleted-both")).toBe("✗ 1 empty cell: “bread” was deleted");
    expect(q("builder-cell-1")?.dataset.gone).toBe("true");
    await settle(900); // the builder's own send and the follower had their time
    expect([await boardIds(), sentFiles()]).toEqual([["both", "other"], []]);
    expect((await boardsNow()).both.lost?.bread?.label).toBe("bread");

    await press("builder-undo");
    await waitUntil(() => q("builder-artboard-lone") !== null && q("builder-artboard-deleted-both") === null, "back", 8000);
    expect([await boardIds(), await packages()]).toEqual([["both", "lone", "other"], ["both", "lone"]]);
    expect(q("sheet-notice")).toBeNull();
    await waitUntil(() => text("builder-db-lone") === "✓ In DB", "its files are the ones it had");
    await settle(900);
    expect((await boardsNow()).both.lost).toBeUndefined();
    expect(sentFiles()).toEqual([]); // nothing had to be made again
  }, 30_000);

  it("the sheet on the stage leaves: another one takes its place", async () => {
    await press("builder-artboard-lone");
    await press("builder-cell-decline-0");
    await waitUntil(() => q("builder-artboard-lone") === null, "it left");
    await waitUntil(() => q("builder-artboard-other")?.getAttribute("aria-selected") === "true", "the next one of its template is open");
    await settle(900);
    expect(await boardIds()).toEqual(["both", "other"]);
  }, 20_000);

  it("a sheet that has another icon on the stage already, only not saved, is kept", async () => {
    await press("builder-artboard-lone");
    await press("builder-cell-exclude-0"); // another icon in its only cell
    await waitUntil(() => q("builder-cell-decline-0") !== null, "it is there");
    await decide("declined", ["bread"]);
    await waitUntil(() => q("builder-artboard-deleted-lone") !== null, "the saved one has none");
    await press("builder-stage-artboard-save");
    await until(async () => (await boardsNow()).lone?.placedIds[0] !== "bread" && (await boardsNow()).lone !== undefined, "it is in the database with its new icon");
    expect(q("builder-artboard-deleted-lone")).toBeNull();
  }, 20_000);

  it("“needs review” takes the same along, and ✓ brings it back (2027-01-01)", async () => {
    await decide("needs-review", ["bread"]);
    await waitUntil(() => q("builder-artboard-lone") === null, "the sheet of only this icon left");
    await settle(600);
    expect([await boardIds(), await packages(), text("builder-db-both")]).toEqual([["both", "other"], ["both"], "✗ Missing icon · rebuild"]);
    await decide("approved", ["bread"]);
    await waitUntil(() => q("builder-artboard-lone") !== null && q("builder-artboard-deleted-both") === null, "and both are whole again", 8000);
    expect([await boardIds(), await packages()]).toEqual([["both", "lone", "other"], ["both", "lone"]]);
  }, 20_000);
});

describe("a sheet with an empty cell waits for the user", () => {
  it("another icon in the cell: the sheet is valid and its files are made again by themselves", async () => {
    await decide("declined", ["bread"]);
    expect(text("builder-db-both")).toBe("✗ Missing icon · rebuild"); // 2027-01-01: no "save to DB", which could not help
    await press("builder-db-both"); // opens it
    await press("builder-save-db");
    await waitUntil(() => /Not saved — “bread” was deleted — put another icon there first/.test(text("builder-db-both")), "no files of it");
    await press("builder-cell-exclude-1");
    await waitUntil(() => q("builder-cell-1")?.dataset.gone === undefined && q("builder-cell-1") !== null, "another icon is in the cell");
    await press("builder-stage-artboard-save");
    await waitUntil(() => q("builder-artboard-deleted-both") === null, "nothing is empty");
    await until(async () => JSON.stringify(await iconsOf("both")) === JSON.stringify(["apple", "cake"]), "its files show the new icon");
    await waitUntil(() => text("builder-db-both") === "✓ In DB", "the row says so", 8000);
  }, 30_000);

  it("a cell that is left empty is not filled: still no files, until an icon is put there", async () => {
    await decide("declined", ["bread"]);
    await press("builder-artboard-both");
    await press("builder-cell-exclude-1", { shiftKey: true });
    await press("builder-stage-artboard-save");
    await waitUntil(() => text("builder-artboard-deleted-both") === "✗ 1 empty cell", "the row says so");
    await settle(900);
    expect(sentFiles()).toEqual([]);
    await press("builder-save-db");
    await waitUntil(() => /Not saved — 1 cell is empty since an icon was deleted/.test(text("builder-db-both")), "nor by hand");
    const cake = document.querySelector<HTMLElement>('[data-testid^="builder-asset-"][data-asset-id="cake"]')!;
    await act(async () => { cake.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    await press("builder-stage-artboard-save");
    await until(async () => JSON.stringify(await iconsOf("both")) === JSON.stringify(["apple", "cake"]), "its files are made now");
  }, 30_000);

  it("the Upload tab holds it back until then, says why, and the bar names it", async () => {
    await press("tab-stock-upload");
    await waitUntil(() => q("stock-row-both") !== null && q("stock-row-lone") !== null, "both are listed", 8000);
    await decide("declined", ["bread"]);
    await waitUntil(() => q("stock-row-lone") === null, "the removed one left the list");
    await waitUntil(() => /Missing icon: “bread” was removed — rebuild the sheet/.test(text("stock-declined-icon-both")), "the row says why");
    expect(text("stock-links")).toMatch(/1 sheet with an empty cell: its icon was declined/);
    await settle(700); // the open builder has sent its own change
    await db.post("/library/artboards/put", { items: [rowOf({ ...(await boardsNow()).both, placedIds: ["apple", "cake"] })] }); // filled in another window
    await decide("needs-review", ["nobody"]); // anything that makes the app ask again
    await waitUntil(() => !/Missing icon/.test(text("stock-declined-icon-both")), "it does not wait any more", 8000);
  }, 30_000);

  it("the builder was not open: it shows the empty cell when it is opened, and what left is not there", async () => {
    await reopen("tab-upload");
    await decide("declined", ["bread"]);
    await until(async () => (await boardIds()).length === 2, "one left");
    await press("tab-svg-builder"); await press("builder-template-check-tpl-pair");
    await waitUntil(() => text("builder-artboard-deleted-both") === "✗ 1 empty cell: “bread” was deleted", "it waits", 8000);
    expect(q("builder-artboard-lone")).toBeNull();
  }, 20_000);
});
