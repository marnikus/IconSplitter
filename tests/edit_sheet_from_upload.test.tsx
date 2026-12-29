// @vitest-environment happy-dom
// edit_sheet_from_upload.test.tsx — ✎ Edit on a sheet of the Upload tab (2026-12-28, docs/current/sor/edit-from-lists.md; user: "if
// it is a sheet it opens SVG builder with this artboard and lets the user edit it quickly, then a small arrow to return
// back to the list in the other tab"). The real database code answers (helpers/statedb.ts).
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getAppState } from "../src/state/appstore";
import { boardIds, db, decide, iconsOf, press, q, reopen, sentFiles, sheetApp, text, until } from "./helpers/sheetapp";
import { settle, waitUntil } from "./helpers/quiet";

vi.mock("../src/batch/store", async (importOriginal) => ({ ...await importOriginal<typeof import("../src/batch/store")>(), saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) }));
sheetApp();
beforeEach(async () => { await press("builder-auto-save"); }); // on, as the user has it
const NAME = "“t_v1”"; // the file's name, as its row in Upload has it

const opened = (id: string) => waitUntil(() => q(`builder-artboard-${id}`)?.getAttribute("aria-selected") === "true" && q("builder-cell-0") !== null, `${id} is on the stage`, 8000);
const inUpload = async () => { await press("tab-stock-upload"); await waitUntil(() => q("stock-row-both") !== null && q("stock-row-lone") !== null, "the sheets are listed", 8000); };

describe("✎ Edit on a sheet", () => {
  it("the builder was never opened: it opens with this sheet; a change goes into its finished files on the way back", async () => {
    await reopen("tab-upload"); await inUpload();
    await press("stock-check-lone");
    await press("stock-edit-both");
    expect([getAppState().tab, text("edit-return")]).toEqual(["svgBuilder", "← Upload"]);
    await opened("both");
    expect(text("edit-return-text")).toBe(`✎ ${NAME} — a change goes into its finished files when you go back`);
    await press("builder-cell-exclude-1"); // another icon than bread
    await waitUntil(() => q("builder-cell-exclude-1") !== null, "it is there");
    await press("edit-return"); // at once: Automatic save had no time yet
    expect([getAppState().tab, getAppState().stockUpload.checked, q("edit-return")]).toEqual(["stockUpload", ["lone"], null]);
    await until(async () => JSON.stringify(await iconsOf("both")) === JSON.stringify(["apple", "cake"]), "the finished files have it");
    expect(sentFiles()).toEqual(["both"]);
  }, 30_000);

  it("nothing was changed: nothing is made again", async () => {
    await inUpload(); await press("stock-edit-lone"); await opened("lone");
    await press("edit-return"); await settle(900);
    expect([getAppState().tab, sentFiles()]).toEqual(["stockUpload", []]);
  }, 20_000);

  it("✕ hides the line and stays; the tab is then an ordinary one", async () => {
    await inUpload(); await press("stock-edit-both"); await opened("both");
    await press("edit-return-stay");
    expect([getAppState().tab, q("edit-return")]).toEqual(["svgBuilder", null]);
  }, 20_000);

  it("a sheet that is not in the builder any more, only its finished files: it says so", async () => {
    await db.post("/library/artboards/put", { items: [], remove: ["both"] });
    expect(await boardIds()).toEqual(["lone", "other"]);
    await reopen("tab-upload"); await inUpload();
    await press("stock-edit-both");
    await waitUntil(() => text("edit-return-text") === `${NAME} is not in the SVG builder any more — only its finished files are left`, "it says why", 8000);
    await press("edit-return");
    expect(getAppState().tab).toBe("stockUpload");
  }, 20_000);

  it("Automatic save is off: the line says so; an edit that was not saved stays on the stage, ✓ Save artboard puts it into the files", async () => {
    await press("builder-auto-save");
    await inUpload(); await press("stock-edit-both"); await opened("both");
    expect(text("edit-return-text")).toBe(`✎ ${NAME} — Automatic save is off: ✓ Save artboard before you go back`);
    await press("builder-cell-exclude-1"); await waitUntil(() => q("builder-cell-exclude-1") !== null, "another icon");
    await press("edit-return"); await settle(500);
    expect(sentFiles()).toEqual([]);
    await press("stock-edit-both"); await opened("both");
    await press("builder-stage-artboard-save"); await press("edit-return");
    await until(async () => (await iconsOf("both")).includes("cake"), "the change is in its files");
  }, 30_000);

  it("a click on the tab itself is a way back too", async () => {
    await inUpload(); await press("stock-edit-both"); await opened("both");
    await press("builder-cell-exclude-1");
    await act(async () => { q("tab-stock-upload")!.click(); });
    expect(q("edit-return")).toBeNull();
    await until(async () => (await iconsOf("both")).includes("cake"), "the change is in its files");
  }, 30_000);
});

// 2026-12-29, the user on the yellow warning "6 sheets with empty cells": "add link and edit this row in this warning"
describe("✎ Edit in the warning about finished files", () => {
  it("the name and ✎ open the sheet with the empty cell; filled, the list is still open on the way back and does not name it any more", async () => {
    await decide("declined", ["bread"]); await press("tab-stock-upload");
    await press("stock-links-show");
    await waitUntil(() => /^t_v1 bread left it: ✎ Edit it and click the red cell to put another icon there/.test(q("file-link-both")?.querySelector(".file-link-words")?.textContent ?? ""), "the row says what to do", 8000);
    await press("file-link-open-both"); await opened("both"); // the name is a link
    expect([getAppState().tab, text("edit-return")]).toEqual(["svgBuilder", "← Upload"]);
    await press("edit-return");
    expect(q("file-links-list")).not.toBeNull();
    await press("file-link-edit-both"); await opened("both");
    await press("builder-cell-exclude-1"); // another icon in the empty cell
    await waitUntil(() => q("builder-cell-1")?.dataset.gone === undefined, "it is filled");
    await press("edit-return");
    await until(async () => JSON.stringify(await iconsOf("both")) === JSON.stringify(["apple", "cake"]), "its files are made again");
    await waitUntil(() => q("file-link-both") === null, "it is not named any more", 8000);
  }, 30_000);
});
