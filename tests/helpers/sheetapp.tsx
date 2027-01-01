// sheetapp.tsx — the whole app on 🗄 Database with the real database code (helpers/statedb.ts), for the tests of finished
// sheets: three icons, the sheets "both" (apple, bread), "lone" (bread) and "other" (apple); the first two are finished.
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, vi } from "vitest";
import Workbench from "../../src/ui/Workbench";
import { DEFAULT_FORMAT_OPTIONS } from "../../src/lib/exportformats";
import { newArtboard, type FinalArtboard } from "../../src/lib/svgBuilder/artboards";
import { DEFAULT_CONFIG, parseSheetConfig } from "../../src/lib/svgBuilder/config";
import { newTemplate } from "../../src/lib/svgBuilder/templates";
import { resetFileFollow } from "../../src/library/filefollow";
import { followTiming } from "../../src/library/filefollower";
import { resetFileLinks } from "../../src/library/filelinks";
import { resetPackageNotes } from "../../src/library/packagenotes";
import { resetAppStore } from "../../src/state/appstore";
import { setLibraryMode } from "../../src/state/librarymode";
import { applySvgReviewPatch } from "../../src/svg/reviewundo";
import { resetLibrarySent } from "../../src/svgBuilder/actions/librarysource";
import { saveBuilderFormats } from "../../src/svgBuilder/formatstore";
import { resetLostSheets } from "../../src/svgBuilder/lostsheets";
import { resetSheetWorld } from "../../src/svgBuilder/sheetworld";
import { clearUploadNamesInMemory } from "../../src/upload/uploadnamestore";
import { settle, waitUntil } from "./quiet";
import { ICON_ASSET } from "./sheetpackage";
import { startStateHelper, type StateHelper } from "./statedb";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>', NOW = "2026-12-01T00:00:00.000Z";
const asset = (id: string) => ({ ...ICON_ASSET, id, base: id, label: id, category: "food", version: 1, fingerprint: "24:1", svgPath: `food/${id}.svg`, svgName: `${id}.svg`, metaPath: `food/${id}.svg.json` });
const icon = (id: string) => ({ id, name: id, label: id, style: "base", category: "food", svg: SVG, version: 1, fingerprint: "24:1", tags: [], sourceRoot: "icons", sourcePath: `food/${id}.svg`, asset: asset(id) });
/** A sheet of so many cells in one row; no banner and no captions: words need the browser's fonts. */
const template = (id: string, columns: number) => newTemplate(parseSheetConfig({ ...DEFAULT_CONFIG, banner: { ...DEFAULT_CONFIG.banner, position: "none" }, grid: { ...DEFAULT_CONFIG.grid, captions: false, columns, rows: 1 } }), [], NOW, id);
const PAIR = template("tpl-pair", 2), ONE = template("tpl-one", 1);
export const board = (id: string, placedIds: string[]): FinalArtboard => ({ ...newArtboard(placedIds.length === 1 ? ONE : PAIR, [], { now: NOW, id, placedIds }), name: id, exportedAt: NOW, countedIds: placedIds, folder: `_artboard_sheets/2026-12/2026-12-01/t/artboard_01_${id}` });
export const rowOf = (a: FinalArtboard) => ({ id: a.id, templateId: a.templateId, name: a.name, folder: a.folder, exportedAt: a.exportedAt, json: a });

export let db: StateHelper;
let host: HTMLDivElement, ui: Root;
export const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
export const text = (id: string) => q(id)?.textContent ?? "";
export const press = async (id: string, how: MouseEventInit = {}) => {
  await waitUntil(() => q(id) !== null && (q(id) as HTMLButtonElement).disabled !== true, `${id} can be clicked`);
  await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true, ...how })); });
  await settle(0);
};
export const boardsNow = async () => Object.fromEntries(((await db.post("/library/artboards/list")).artboards as Array<{ json: FinalArtboard }>).map((a) => [a.json.id, a.json]));
export const boardIds = async () => Object.keys(await boardsNow()).sort();
/** The finished files of sheets; an approved icon's own are made by themselves (2027-01-01, library_first_files). */
export const packages = async () => ((await db.post("/library/packages/list")).packages as Array<{ id: string; kind: string }>).filter((p) => p.kind === "sheet").map((p) => p.id).sort();
export const iconsOf = async (id: string) => Object.keys(((await db.post("/library/packages/records", { ids: [id] })).records as Record<string, { icons: object }>)[id].icons).sort();
export const sentFiles = () => db.calls.filter((c) => c.url === "/library/packages/put").flatMap((c) => (c.body.items as Array<{ id: string; kind: string }>).filter((i) => i.kind === "sheet").map((i) => i.id));
export async function until(ask: () => Promise<boolean>, what: string, ms = 8000): Promise<void> {
  for (const end = Date.now() + ms; !(await ask());) { if (Date.now() > end) throw new Error(`never: ${what} · ${text("builder-toast")} · ${JSON.stringify(await boardIds())}`); await settle(60); }
}
export async function start(tab = "tab-svg-builder"): Promise<void> {
  host = document.createElement("div"); document.body.append(host); ui = createRoot(host);
  await act(async () => { ui.render(<Workbench />); });
  await press(tab);
}
/** A new page on the same database. */
export async function reopen(tab: string): Promise<void> {
  await act(async () => { ui.unmount(); }); host.remove(); resetAppStore(); resetLibrarySent();
  await start(tab);
}
async function openLists(): Promise<void> {
  await press("builder-template-check-tpl-pair"); await press("builder-template-check-tpl-one");
  await waitUntil(() => q("builder-artboard-both") !== null && q("builder-artboard-lone") !== null, "the sheets are listed");
}
export const decide = (review: "declined" | "needs-review" | "approved", ids: string[]) => act(async () => { await applySvgReviewPatch({ recs: ids.map((id) => ({ id, review })) }).catch(() => false); });

const TIMING = { ...followTiming };
/** Called once in a test file: the app is started before each test, with two finished sheets. */
export function sheetApp(): void {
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
}
