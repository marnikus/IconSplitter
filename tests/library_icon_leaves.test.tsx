// @vitest-environment happy-dom
// library_icon_leaves.test.tsx — an icon is declined or removed on 🗄 Database (2026-12-28,
// docs/current/sor/library-icon-leaves.md; user: "the single artboard that includes only this icon should be removed from the
// DB as well. If a sheet contains only removed and declined icons it should be removed also… this incomplete sheet is no
// longer valid and waits until the user edits and fills all cells"). The real database code answers (helpers/statedb.ts).
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { DEFAULT_FORMAT_OPTIONS } from "../src/lib/exportformats";
import { newArtboard, type FinalArtboard } from "../src/lib/svgBuilder/artboards";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import { resetFileFollow } from "../src/library/filefollow";
import { followTiming } from "../src/library/filefollower";
import { resetFileLinks } from "../src/library/filelinks";
import { resetPackageNotes } from "../src/library/packagenotes";
import { resetAppStore } from "../src/state/appstore";
import { setLibraryMode } from "../src/state/librarymode";
import { announceSvgReviews } from "../src/svg/reviewundo";
import { resetLibrarySent } from "../src/svgBuilder/actions/librarysource";
import { saveBuilderFormats } from "../src/svgBuilder/formatstore";
import { resetLostSheets } from "../src/svgBuilder/lostsheets";
import { resetSheetWorld } from "../src/svgBuilder/sheetworld";
import { clearUploadNamesInMemory } from "../src/upload/uploadnamestore";
import { settle, waitUntil } from "./helpers/quiet";
import { ICON_ASSET } from "./helpers/sheetpackage";
import { startStateHelper, type StateHelper } from "./helpers/statedb";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("../src/batch/store", async (importOriginal) => ({ ...await importOriginal<typeof import("../src/batch/store")>(), saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) }));

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>', NOW = "2026-12-01T00:00:00.000Z";
const asset = (id: string) => ({ ...ICON_ASSET, id, base: id, label: id, category: "food", version: 1, fingerprint: "24:1", svgPath: `food/${id}.svg`, svgName: `${id}.svg`, metaPath: `food/${id}.svg.json` });
const icon = (id: string) => ({ id, name: id, label: id, style: "base", category: "food", svg: SVG, version: 1, fingerprint: "24:1", tags: [], sourceRoot: "icons", sourcePath: `food/${id}.svg`, asset: asset(id) });
/** A sheet of so many cells in one row; no banner and no captions: words need the browser's fonts. */
const template = (id: string, columns: number) => newTemplate(parseSheetConfig({ ...DEFAULT_CONFIG, banner: { ...DEFAULT_CONFIG.banner, position: "none" }, grid: { ...DEFAULT_CONFIG.grid, captions: false, columns, rows: 1 } }), [], NOW, id);
const PAIR = template("tpl-pair", 2), ONE = template("tpl-one", 1);
const board = (id: string, placedIds: string[]): FinalArtboard => ({ ...newArtboard(placedIds.length === 1 ? ONE : PAIR, [], { now: NOW, id, placedIds }), name: id, exportedAt: NOW, countedIds: placedIds, folder: `_artboard_sheets/2026-12/2026-12-01/t/artboard_01_${id}` });
const rowOf = (a: FinalArtboard) => ({ id: a.id, templateId: a.templateId, name: a.name, folder: a.folder, exportedAt: a.exportedAt, json: a });

let db: StateHelper, host: HTMLDivElement, ui: Root;
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const text = (id: string) => q(id)?.textContent ?? "";
const press = async (id: string, how: MouseEventInit = {}) => {
  await waitUntil(() => q(id) !== null && (q(id) as HTMLButtonElement).disabled !== true, `${id} can be clicked`);
  await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true, ...how })); });
  await settle(0);
};
const boardsNow = async () => Object.fromEntries(((await db.post("/library/artboards/list")).artboards as Array<{ json: FinalArtboard }>).map((a) => [a.json.id, a.json]));
const boardIds = async () => Object.keys(await boardsNow()).sort();
const packages = async () => Object.keys((await db.post("/library/packages/saved")).packages as object).sort();
const iconsOf = async (id: string) => Object.keys(((await db.post("/library/packages/records", { ids: [id] })).records as Record<string, { icons: object }>)[id].icons).sort();
const sentFiles = () => db.calls.filter((c) => c.url === "/library/packages/put").flatMap((c) => (c.body.items as Array<{ id: string }>).map((i) => i.id));
async function until(ask: () => Promise<boolean>, what: string, ms = 8000): Promise<void> {
  for (const end = Date.now() + ms; !(await ask());) { if (Date.now() > end) throw new Error(`never: ${what} · ${text("builder-toast")} · ${JSON.stringify(await boardIds())}`); await settle(60); }
}
async function start(tab = "tab-svg-builder"): Promise<void> {
  host = document.createElement("div"); document.body.append(host); ui = createRoot(host);
  await act(async () => { ui.render(<Workbench />); });
  await press(tab);
}
async function openLists(): Promise<void> {
  await press("builder-template-check-tpl-pair"); await press("builder-template-check-tpl-one");
  await waitUntil(() => q("builder-artboard-both") !== null && q("builder-artboard-lone") !== null, "the sheets are listed");
}
const decide = (review: "declined" | "needs-review" | "approved", ids: string[]) => act(async () => { announceSvgReviews(ids.map((id) => ({ id, review, noFile: true }))); });

const TIMING = { ...followTiming };
beforeEach(async () => {
  localStorage.clear(); resetAppStore(); resetLibrarySent(); resetSheetWorld(); resetPackageNotes(); resetFileLinks(); resetFileFollow(); resetLostSheets(); clearUploadNamesInMemory();
  Object.assign(followTiming, { gatherMs: 20, restMs: 0, lookMs: 20, againMs: 200 });
  db = startStateHelper();
  vi.stubGlobal("showDirectoryPicker", vi.fn()); // Chrome or Edge
  await db.post("/library/icons/put", { icons: ["apple", "bread", "cake"].map(icon) });
  await db.post("/library/templates/put", { items: [PAIR, ONE].map((t) => ({ id: t.id, name: t.name, folder: null, json: t })) });
  await db.post("/library/artboards/put", { items: [board("both", ["apple", "bread"]), board("lone", ["bread"]), board("other", ["apple"])].map(rowOf) });
  setLibraryMode("database");
  saveBuilderFormats({ ...DEFAULT_FORMAT_OPTIONS, expandText: false });
  await start(); await openLists();
  for (const id of ["both", "lone"]) { await press(`builder-db-${id}`); await waitUntil(() => text(`builder-db-${id}`) === "✓ In DB", `${id} is finished`, 8000); }
  await settle(600); // the use is counted and sent
  db.calls.length = 0;
});
afterEach(async () => {
  await act(async () => { ui.unmount(); });
  host.remove(); Object.assign(followTiming, TIMING); vi.unstubAllGlobals(); await db.close();
});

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

  it("“needs review” is no refusal: nothing but the icon leaves", async () => {
    await decide("needs-review", ["bread"]);
    await waitUntil(() => q("builder-artboard-deleted-lone") !== null, "both sheets wait");
    await settle(600);
    expect([await boardIds(), await packages()]).toEqual([["both", "lone", "other"], ["both", "lone"]]);
    await decide("approved", ["bread"]);
    await waitUntil(() => q("builder-artboard-deleted-lone") === null, "and are whole again", 8000);
  }, 20_000);
});

describe("a sheet with an empty cell waits for the user", () => {
  it("another icon in the cell: the sheet is valid and its files are made again by themselves", async () => {
    await decide("declined", ["bread"]);
    await press("builder-artboard-both");
    await press("builder-db-both");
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
    await press("builder-db-both");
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
    await waitUntil(() => /Empty cell: “bread” left it/.test(text("stock-declined-icon-both")), "the row says why");
    expect(text("stock-links")).toMatch(/1 sheet with an empty cell: its icon was declined/);
    await settle(700); // the open builder has sent its own change
    await db.post("/library/artboards/put", { items: [rowOf({ ...(await boardsNow()).both, placedIds: ["apple", "cake"] })] }); // filled in another window
    await decide("needs-review", ["nobody"]); // anything that makes the app ask again
    await waitUntil(() => !/Empty cell/.test(text("stock-declined-icon-both")), "it does not wait any more", 8000);
  }, 30_000);

  it("the builder was not open: it shows the empty cell when it is opened, and what left is not there", async () => {
    await act(async () => { ui.unmount(); }); host.remove(); resetAppStore(); resetLibrarySent();
    await start("tab-upload");
    await decide("declined", ["bread"]);
    await until(async () => (await boardIds()).length === 2, "one left");
    await press("tab-svg-builder"); await press("builder-template-check-tpl-pair");
    await waitUntil(() => text("builder-artboard-deleted-both") === "✗ 1 empty cell: “bread” was deleted", "it waits", 8000);
    expect(q("builder-artboard-lone")).toBeNull();
  }, 20_000);
});
