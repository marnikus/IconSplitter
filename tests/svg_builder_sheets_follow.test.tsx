// @vitest-environment happy-dom
// svg_builder_sheets_follow.test.tsx — a finished sheet's files follow its icons by themselves (2026-12-27,
// docs/current/sor/library-sheets-follow.md; user: "why it asks me to update the sheet in the builder after an icon is
// changed? It is already in the DB and all icons are linked, why does it not do so automatically?"). The real database code
// answers here (helpers/statedb.ts).
import "fake-indexeddb/auto";
import { createHash } from "node:crypto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { newExportRecord } from "../src/lib/upload/export";
import { DEFAULT_UPLOAD_SETTINGS, settingsFingerprint } from "../src/lib/upload/settings";
import { DEFAULT_FORMAT_OPTIONS } from "../src/lib/exportformats";
import { markRunning } from "../src/lib/runbusy";
import { newArtboard, type FinalArtboard } from "../src/lib/svgBuilder/artboards";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import { announceLibraryChanged } from "../src/library/approvalsync";
import { resetFileLinks } from "../src/library/filelinks";
import { onPackagesChanged, resetPackageNotes } from "../src/library/packagenotes";
import { followTiming } from "../src/library/filefollower";
import { resetFileFollow } from "../src/library/filefollow";
import { resetAppStore } from "../src/state/appstore";
import { setLibraryMode } from "../src/state/librarymode";
import { resetLibrarySent } from "../src/svgBuilder/actions/librarysource";
import { saveBuilderFormats } from "../src/svgBuilder/formatstore";
import { resetSheetWorld } from "../src/svgBuilder/sheetworld";
import { clearUploadNamesInMemory } from "../src/upload/uploadnamestore";
import { settle, waitUntil } from "./helpers/quiet";
import { ICON_ASSET } from "./helpers/sheetpackage";
import { startStateHelper, type StateHelper } from "./helpers/statedb";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("../src/batch/store", async (importOriginal) => ({ ...await importOriginal<typeof import("../src/batch/store")>(), saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) }));

const svg = (d: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const OLD = svg("M3 3h18v18H3z"), NEW = svg("M4 4h16v16H4z"), NEWER = svg("M5 5h14v14H5z"), NOW = "2026-12-01T00:00:00.000Z";
const mark = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);
const asset = (id: string, version: number) => ({ ...ICON_ASSET, id, base: id, label: id, category: "food", version, fingerprint: `24:${version}`, svgPath: `food/${id}.svg`, svgName: `${id}.svg`, metaPath: `food/${id}.svg.json` });
const icon = (id: string, text = OLD, version = 1) => ({ id, name: id, label: id, style: "base", category: "food", svg: text, version, fingerprint: `24:${version}`, tags: [], sourceRoot: "icons", sourcePath: `food/${id}.svg`, asset: asset(id, version) });
// no banner and no captions: words need the browser's font outliner, which this test has not
const TEMPLATE = newTemplate(parseSheetConfig({ ...DEFAULT_CONFIG, banner: { ...DEFAULT_CONFIG.banner, position: "none" }, grid: { ...DEFAULT_CONFIG.grid, captions: false } }), [], NOW, "tpl-1");
const board = (id: string, placedIds: string[], over: Partial<FinalArtboard> = {}): FinalArtboard => ({ ...newArtboard(TEMPLATE, [], { now: NOW, id, placedIds }), name: id, exportedAt: NOW, countedIds: placedIds, folder: `_artboard_sheets/2026-12/2026-12-01/t/artboard_01_${id}`, ...over });
const rowOf = (a: FinalArtboard) => ({ id: a.id, templateId: a.templateId, name: a.name, folder: a.folder, exportedAt: a.exportedAt, json: a });

let db: StateHelper, host: HTMLDivElement, ui: Root;
const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const text = (id: string) => q(id)?.textContent ?? "";
const click = async (id: string) => { await waitUntil(() => q(id) !== null && (q(id) as HTMLButtonElement).disabled !== true, `${id} can be clicked`); await act(async () => { q(id)!.click(); }); await settle(0); };
const links = async () => (await db.post("/library/packages/links")).links as Record<string, { state: string }>;
const recordOf = async (id: string) => ((await db.post("/library/packages/records", { ids: [id] })).records as Record<string, { icons: Record<string, string>; uploadName: string; metadata: Record<string, unknown> | null }>)[id];
const filesOf = async (id: string) => (await db.post("/library/packages/files", { id })).files as { svg: string; epsBase64: string };
const boardsNow = async () => Object.fromEntries(((await db.post("/library/artboards/list")).artboards as Array<{ json: FinalArtboard }>).map((a) => [a.json.id, a.json]));
/** Whose files were sent, one line per request. */
const sent = (only: readonly string[] = ["sheet", "icon"]) => db.calls.filter((c) => c.url === "/library/packages/put")
  .map((c) => (c.body.items as Array<{ id: string; kind: string }>).filter((i) => only.includes(i.kind)).map((i) => i.id).join(" ")).filter((ids) => ids !== "");
/** The sheets among them: an approved icon has files of its own too, which follow it (2027-01-01, library_first_files). */
const sheetsSent = () => sent(["sheet"]);
const redraw = async (id: string, drawing: string, version: number) => { await db.post("/library/icons/put", { icons: [icon(id, drawing, version)] }); await act(async () => { announceLibraryChanged({ saved: [id], removed: [] }); }); };
const shows = (id: string, icons: Record<string, string>) => async () => JSON.stringify((await recordOf(id)).icons) === JSON.stringify(Object.fromEntries(Object.entries(icons).map(([k, v]) => [k, mark(v)])));
/** An answer of the database that is waited for. */
async function until(ask: () => Promise<boolean>, what: string, ms = 8000): Promise<void> {
  for (const end = Date.now() + ms; !(await ask());) { if (Date.now() > end) throw new Error(`never: ${what} · sent ${JSON.stringify(sent())}`); await settle(60); }
}
async function start(tab = "tab-svg-builder"): Promise<void> {
  host = document.createElement("div"); document.body.append(host); ui = createRoot(host);
  await act(async () => { ui.render(<Workbench />); });
  await click(tab);
}
/** The files as 🗄 Save to DB made them, from the icons as they were then. */
async function finish(ids: string[]): Promise<void> {
  await start();
  await click("builder-template-check-tpl-1");
  for (const id of ids) { await click(`builder-db-${id}`); await waitUntil(() => text(`builder-db-${id}`) === "✓ In DB", `${id} is saved`, 8000); }
  await settle(600); // the use is counted and sent
  await until(async () => Object.values(await links()).every((l) => l.state !== "none"), "every icon has its own files too");
  await act(async () => { ui.unmount(); }); host.remove();
  resetAppStore(); // the next start opens on another tab: the builder was not opened yet
  db.calls.length = 0;
}

const TIMING = { ...followTiming };
beforeEach(async () => {
  localStorage.clear(); resetAppStore(); resetLibrarySent(); resetSheetWorld(); resetPackageNotes(); resetFileLinks(); resetFileFollow(); clearUploadNamesInMemory();
  Object.assign(followTiming, { gatherMs: 20, restMs: 0, lookMs: 20, againMs: 200 });
  db = startStateHelper();
  vi.stubGlobal("showDirectoryPicker", vi.fn()); // Chrome or Edge
  await db.post("/library/icons/put", { icons: ["apple", "bread", "cake"].map((id) => icon(id)) });
  await db.post("/library/templates/put", { items: [{ id: TEMPLATE.id, name: TEMPLATE.name, folder: null, json: TEMPLATE }] });
  await db.post("/library/artboards/put", { items: [board("art-1", ["apple", "bread"]), board("art-2", ["bread"]), board("art-3", ["apple"], { exportedAt: null, countedIds: [] })].map(rowOf) });
  setLibraryMode("database");
  saveBuilderFormats({ ...DEFAULT_FORMAT_OPTIONS, expandText: false });
  await finish(["art-1", "art-2"]);
});
afterEach(async () => {
  await act(async () => { ui.unmount(); });
  host.remove(); Object.assign(followTiming, TIMING); markRunning("library-import", false);
  vi.unstubAllGlobals(); await db.close();
});

/** The files of a sheet as its stock got them: another name than the sheet's own, and a text accepted in the Upload tab. */
const TEXT = { title: "Fresh food line icon collection", description: "Apple and bread drawn with thin lines for menus", tags: ["icon", "pictogram", "vector", "stroke", "line", "editable", "web", "apple", "bread", "food"] };
const LONG = `Fresh_food_line_icon_collection_Apples_${"and_bread_".repeat(9)}for_menus`, CUT = "Fresh_food_line_icon_collection_Apples";
async function asSent(id: string, name: string, sheet: Partial<FinalArtboard>): Promise<void> {
  const old = await recordOf(id), files = await filesOf(id), at = (await boardsNow())[id];
  const metadata = { ...TEXT, state: "accepted", prompt: "", provider: "local", model: "manual", requestId: null, usage: { input: null, output: null, total: null }, cost: null, costBasis: "none", fingerprint: "text-1", validation: { ok: true, errors: [], warnings: [] } };
  await db.post("/library/packages/put", { items: [{ id, kind: "sheet", exportDir: `${at.folder}/export`, stem: name, svg: files.svg, epsBase64: files.epsBase64, sheet: null, record: { ...old, uploadName: name, metadata } }] });
  await db.post("/library/artboards/put", { items: [rowOf({ ...at, ...sheet })] });
}
const DRAFT = { ...TEXT, tags: TEXT.tags.slice(1), state: "draft", validation: { ok: false, errors: ["missing mandatory tags: icon"], warnings: [] }, fingerprint: "text-0" } as unknown as FinalArtboard["metadata"];
const nameOf = async (id: string) => ((await db.post("/library/packages/list")).packages as Array<{ id: string; stem: string }>).find((p) => p.id === id)?.stem;

describe("only the drawings change", () => {
  it("a name the export folder had to cut and a text accepted in the Upload tab stay, and the row says ✓ In DB", async () => {
    await asSent("art-1", CUT, { uploadName: LONG, metadata: DRAFT });
    await start("tab-stock-upload");
    await redraw("apple", NEW, 2);
    await until(shows("art-1", { apple: NEW, bread: OLD }), "made again");
    const record = await recordOf("art-1");
    expect([await nameOf("art-1"), record.uploadName]).toEqual([CUT, CUT]);
    expect(record.metadata).toMatchObject({ ...TEXT, state: "accepted", fingerprint: "text-1" });
    expect((await filesOf("art-1")).svg).toContain(TEXT.description);
    await click("tab-svg-builder"); await click("builder-template-check-tpl-1");
    await waitUntil(() => text("builder-db-art-1") === "✓ In DB", "nothing is left to do", 8000);
  });

  it("a sheet that was renamed since keeps its files' name, and its row still offers 🗄 Save to DB — which takes the new one, and not the draft", async () => {
    await asSent("art-1", "Food_icons", { uploadName: "Bakery_icons", metadata: DRAFT });
    await start();
    await click("builder-template-check-tpl-1");
    await redraw("apple", NEW, 2);
    await until(shows("art-1", { apple: NEW, bread: OLD }), "made again");
    expect(await nameOf("art-1")).toBe("Food_icons");
    await waitUntil(() => text("builder-db-art-1") === "↻ Changed · save to DB", "the row says so");
    await click("builder-db-art-1");
    await waitUntil(() => text("builder-db-art-1") === "✓ In DB", "saved", 8000);
    expect([await nameOf("art-1"), (await recordOf("art-1")).metadata]).toMatchObject(["Bakery_icons", { ...TEXT, state: "accepted" }]);
  });
});

// 2027-01-01, the user: "the update icons to a new one asking to update the sheet artboard or single artboard. Make it now automatically"
describe("the row asks for nothing the app does itself", () => {
  const note = () => text("builder-db-art-1"), open = async () => { await start(); await click("builder-template-check-tpl-1"); await waitUntil(() => note() === "✓ In DB", "the row is there", 8000); };

  it("an icon was changed: “Updating by itself”, no button, and ↻ Changed only does not list the sheet; then ✓ In DB", async () => {
    await open();
    markRunning("library-import", true);
    await redraw("apple", NEW, 2);
    await waitUntil(() => note() === "↻ Updating by itself", "the row says so");
    expect(q("builder-db-art-1")!.tagName).toBe("SMALL");
    await click("builder-artboard-changed-only");
    expect(q("builder-artboard-art-1")).toBeNull();
    await click("builder-artboard-clear-filters");
    markRunning("library-import", false);
    await waitUntil(() => note() === "✓ In DB", "made", 8000);
  });

  it("stopped by the user: the sheet can be saved by hand again", async () => {
    await open();
    markRunning("library-import", true);
    await redraw("apple", NEW, 2);
    await waitUntil(() => note() === "↻ Updating by itself", "it waits");
    await click("builder-files-follow-stop");
    await waitUntil(() => note() === "↻ Changed · save to DB", "the button is back");
  });

  it("an icon saved again with the same drawing (an Undo) is no change", async () => {
    await open();
    await db.post("/library/icons/put", { icons: [{ ...icon("apple"), fingerprint: "24:99", asset: { ...asset("apple", 1), fingerprint: "24:99" } }] });
    await act(async () => { announceLibraryChanged({ saved: ["apple"], removed: [] }); });
    await settle(600);
    expect([note(), sent()]).toEqual(["✓ In DB", []]);
  });

  it("a removed icon: the sheet is missing one, its note opens it, and it is nobody's “Changed”", async () => {
    await open();
    await db.post("/library/icons/remove", { ids: ["apple"], declined: ["apple"] });
    await act(async () => { announceLibraryChanged({ saved: [], removed: ["apple"], sheets: { gone: [], waiting: [{ id: "art-1", name: "art-1" }], back: [] } }); });
    await waitUntil(() => note() === "✗ Missing icon · rebuild", "the row says it at once");
    await click("builder-artboard-changed-only");
    expect(q("builder-artboard-art-1")).toBeNull();
    await click("builder-artboard-clear-filters");
    const seen = vi.fn(); q("builder-stage")!.scrollIntoView = seen;
    await click("builder-db-art-1");
    await waitUntil(() => q("builder-artboard-art-1")?.classList.contains("is-open") === true, "the sheet is on the stage");
    expect(seen).toHaveBeenCalledTimes(1); // the sheet with its red cell is on the screen, not somewhere above the list
    expect([q("builder-cell-0")?.dataset.gone, sent()]).toEqual(["true", []]); // its red cell waits for another icon: library_icon_leaves
  });
});

/** The finished files of the icon alone, made in SVG to upload. */
async function finishedAlone(id: string): Promise<void> {
  const record = newExportRecord({ pair: { id, base: id, suffix: "", dir: "food" }, workName: id, uploadName: `Nice_${id}`,
    source: { svgPath: `food/${id}.svg`, version: 1, approval: "approved", fingerprint: `sha256:${createHash("sha256").update(OLD).digest("hex")}` },
    settings: { defaults: DEFAULT_UPLOAD_SETTINGS, overrides: {}, effective: DEFAULT_UPLOAD_SETTINGS, fingerprint: settingsFingerprint(DEFAULT_UPLOAD_SETTINGS) },
    svgo: { enabled: true, version: "3", config: "default", beforeBytes: 10, afterBytes: 10, beforeHash: "0", afterHash: "0" }, epsEnabled: true, now: NOW });
  await db.post("/library/packages/put", { items: [{ id, kind: "icon", exportDir: "food/export", stem: `Nice_${id}`, svg: OLD, epsBase64: btoa("%!PS-Adobe-3.0"), sheet: null, record: { ...record, stage: "committed", status: "processed", timestamps: { preparedAt: NOW, committedAt: NOW } } }] });
}

describe("an icon that has finished files of its own and is on a sheet", () => {
  it("both are made again, the lists hear of them together", async () => {
    await finishedAlone("apple");
    await start("tab-stock-upload");
    const told: string[] = [], off = onPackagesChanged((news) => { if (news.saved.length > 0) told.push([...news.saved].sort().join(" ")); });
    await redraw("apple", NEW, 2);
    await until(async () => Object.keys(await links()).length === 0, "nothing is older");
    await waitUntil(() => told.length > 0, "the lists were told");
    off();
    expect([sent(), told]).toEqual([["apple", "art-1"], ["apple art-1"]]);
  });

  it("behind another window its own files are made, the sheet with words waits; an icon changed meanwhile does not wait for the sheet", async () => {
    const seen = vi.spyOn(document, "hidden", "get").mockImplementation(() => true);
    vi.stubGlobal("queryLocalFonts", async () => { throw new DOMException("Page needs to be visible.", "SecurityError"); });
    saveBuilderFormats({ ...DEFAULT_FORMAT_OPTIONS, expandText: true });
    await finishedAlone("apple"); await finishedAlone("cake");
    await start("tab-stock-upload");
    await redraw("apple", NEW, 2);
    await until(async () => sent().join(",") === "apple", "the icon's own");
    await redraw("cake", NEW, 2);
    await until(async () => sent().join(",") === "apple,cake", "another one, while the sheet waits");
    expect((await links())["art-1"].state).toBe("older"); // made when the page is seen: the test of the words below
    seen.mockRestore();
  });
});

describe("a finished sheet follows its icons", () => {
  it("an icon is saved with a new drawing: the files of its finished sheet are made again without a click, nothing else is touched", async () => {
    const other = await recordOf("art-2"), before = await boardsNow();
    await start("tab-stock-upload"); // the builder is not the tab that is shown
    await redraw("apple", NEW, 2);
    await until(shows("art-1", { apple: NEW, bread: OLD }), "the files show the new drawing");
    const files = await filesOf("art-1");
    expect(files.svg).toContain("<svg");
    expect(atob(files.epsBase64)).toMatch(/^%!PS-Adobe/);
    expect(await recordOf("art-2")).toEqual(other); // no changed icon on it
    expect(Object.keys((await db.post("/library/packages/saved")).packages as object).filter((id) => id.startsWith("art-")).sort()).toEqual(["art-1", "art-2"]); // art-3 was never finished: that is the user's word
    expect(await boardsNow()).toEqual(before); // the sheet itself, its date and its counted icons
    expect(sheetsSent()).toEqual(["art-1"]);
    await waitUntil(() => /All \d finished files are of the current icons/.test(text("stock-links-quiet")), "the Upload tab knows it");
    expect(await links()).toEqual({});
  });

  it("what became old while the app was closed is made again when it opens; another change after it is followed too", async () => {
    await db.post("/library/icons/put", { icons: [icon("bread", NEW, 2)] });
    await start();
    await until(shows("art-1", { apple: OLD, bread: NEW }), "the first sheet"); await until(shows("art-2", { bread: NEW }), "the second");
    expect(sheetsSent()).toEqual(["art-1 art-2"]); // one request for a group
    await click("builder-template-check-tpl-1");
    await waitUntil(() => text("builder-db-art-1") === "✓ In DB" && text("builder-db-art-2") === "✓ In DB", "the rows say so");
    await redraw("bread", NEWER, 3);
    await until(shows("art-2", { bread: NEWER }), "the next drawing");
    expect(text("builder-status-text")).not.toMatch(/save or export them again/);
  });

  it("the sheet is taken as the database has it, though this page's list is older", async () => {
    await start();
    await settle(200);
    const changed = { ...(await boardsNow())["art-1"], placedIds: ["apple", "cake"] };
    await db.post("/library/artboards/put", { items: [rowOf(changed)] }); // done in another window
    await redraw("apple", NEW, 2);
    await until(shows("art-1", { apple: NEW, cake: OLD }), "the files are of the newer sheet");
  });

  it("an icon that was put on the sheet since it was finished counts as used from then on", async () => {
    await db.post("/library/artboards/put", { items: [rowOf({ ...(await boardsNow())["art-2"], placedIds: ["bread", "cake"] })] });
    await start("tab-stock-upload");
    await redraw("bread", NEW, 2);
    await until(shows("art-2", { bread: NEW, cake: OLD }), "the files show both");
    await until(async () => (await boardsNow())["art-2"].countedIds.join(" ") === "bread cake", "the use is counted");
    expect((await boardsNow())["art-1"].countedIds).toEqual(["apple", "bread"]);
  });

  it("waits while another run is going; a few are made while the mouse moves, only not while its button is held (2027-01-01)", async () => {
    Object.assign(followTiming, { restMs: 60_000, handsMs: 30 });
    markRunning("library-import", true);
    await start("tab-stock-upload");
    await redraw("apple", NEW, 2);
    await waitUntil(() => /1 sheet with a changed icon/.test(text("stock-files-follow")), "the line says what waits");
    await settle(400);
    expect(sheetsSent()).toEqual([]);
    window.dispatchEvent(new MouseEvent("pointerdown", { buttons: 1 }));
    markRunning("library-import", false);
    await settle(400);
    expect(sheetsSent()).toEqual([]); // a line is being drawn, a list is being dragged
    window.dispatchEvent(new MouseEvent("pointerup"));
    const moving = setInterval(() => window.dispatchEvent(new MouseEvent("pointermove")), 10);
    await until(shows("art-1", { apple: NEW, bread: OLD }), "made while the mouse moves");
    clearInterval(moving);
  });

  it("many at once still wait until the page rests", async () => {
    Object.assign(followTiming, { restMs: 60_000, handsMs: 0, few: 1 });
    await start("tab-stock-upload");
    window.dispatchEvent(new MouseEvent("pointermove"));
    await redraw("bread", NEW, 2);
    await waitUntil(() => /2 sheets with a changed icon/.test(text("stock-files-follow")), "both wait");
    await settle(400);
    expect(sheetsSent()).toEqual([]);
    followTiming.restMs = 0;
    await until(async () => await shows("art-1", { apple: OLD, bread: NEW })() && await shows("art-2", { bread: NEW })(), "at rest");
  });

  it("many sheets are sent in groups, but the lists hear of them once: the Upload tab lists and draws everything anew each time", async () => {
    followTiming.group = 1;
    await start("tab-stock-upload");
    const told: string[] = [], off = onPackagesChanged((news) => { const sheets = news.saved.filter((id) => id.startsWith("art-")); if (sheets.length > 0) told.push(sheets.sort().join(" ")); });
    await redraw("bread", NEW, 2);
    await until(async () => await shows("art-1", { apple: OLD, bread: NEW })() && await shows("art-2", { bread: NEW })(), "both are made again");
    await waitUntil(() => told.length > 0, "the lists were told");
    off();
    expect([sheetsSent().sort(), told]).toEqual([["art-1", "art-2"], ["art-1 art-2"]]);
  });

  it("words need the computer's fonts, which a page behind another window does not get: it waits, and makes them when it is seen", async () => {
    let hidden = true;
    const seen = vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
    vi.stubGlobal("queryLocalFonts", async () => { if (hidden) throw new DOMException("Page needs to be visible.", "SecurityError"); return []; });
    saveBuilderFormats({ ...DEFAULT_FORMAT_OPTIONS, expandText: true });
    await start("tab-stock-upload");
    await redraw("apple", NEW, 2);
    await waitUntil(() => /1 sheet with a changed icon/.test(text("stock-files-follow")), "the line says what waits");
    await settle(400);
    expect(sheetsSent()).toEqual([]);
    expect(text("stock-files-follow")).toMatch(/made again by themselves/); // not given up
    hidden = false;
    await until(shows("art-1", { apple: NEW, bread: OLD }), "in front again");
    seen.mockRestore();
  });

  it("Stop leaves the rest as it is, Go on makes it", async () => {
    markRunning("library-import", true);
    await db.post("/library/icons/put", { icons: [icon("bread", NEW, 2)] });
    await start("tab-stock-upload");
    await waitUntil(() => /2 sheets with a changed icon/.test(text("stock-files-follow")), "two wait");
    expect(q("stock-links")).toBeNull(); // nothing is asked of the user
    expect(q("stock-old-files-art-1")!.textContent).toMatch(/made again by (itself|themselves)/);
    await click("stock-files-follow-stop");
    markRunning("library-import", false);
    await settle(400);
    expect(sheetsSent()).toEqual([]);
    expect(text("stock-files-follow")).toMatch(/2 sheets with a changed icon .*stopped/i);
    await click("stock-files-follow-go");
    await until(shows("art-2", { bread: NEW }), "made");
  });

  it("a sheet whose files cannot be made is tried once, and then asked about with the reason", async () => {
    saveBuilderFormats({ ...DEFAULT_FORMAT_OPTIONS, expandText: false, epsConverter: "inkscape" });
    await start("tab-stock-upload");
    await redraw("apple", NEW, 2);
    await waitUntil(() => /1 sheet with a changed icon/.test(text("stock-links")), "it is asked about", 8000);
    expect(text("stock-old-files-art-1")).toMatch(/Older than a drawing on it — EPS:/);
    await settle(600);
    expect([sheetsSent(), (await links())["art-1"].state, q("stock-files-follow")]).toEqual([[], "older", null]);
  });

  it("a database that refuses is asked again later", async () => {
    const real = globalThis.fetch; let refused = 0;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => (String(url).endsWith("/library/packages/put") && refused++ === 0 ? new Response(JSON.stringify({ ok: false, reason: "disk is full" }), { status: 500 }) : real(url, init)));
    await start();
    await redraw("apple", NEW, 2);
    await until(shows("art-1", { apple: NEW, bread: OLD }), "the second try");
    expect(refused).toBeGreaterThan(1);
  });

  it("on Folders nothing is made", async () => {
    await start("tab-stock-upload");
    await act(async () => { setLibraryMode("folder"); });
    await settle(100);
    await redraw("apple", NEW, 2);
    await settle(500);
    expect([sheetsSent(), (await links())["art-1"].state]).toEqual([[], "older"]);
  });
});
