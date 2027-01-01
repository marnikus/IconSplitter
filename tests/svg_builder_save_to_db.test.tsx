// @vitest-environment happy-dom
// svg_builder_save_to_db.test.tsx — the builder's artboards and the library database (2026-12-25,
// docs/current/sor/library-save-to-db.md; user: "if file in DB should be also visible in SVG to Upload and SVG builder on
// artboards rows", "add option Save to DB — it save it in EPS + SVG versions. PNG is not saving and generation on fly").
import { createHash } from "node:crypto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { resetAppStore } from "../src/state/appstore";
import { setLibraryMode } from "../src/state/librarymode";
import { resetFileFollow, stopFollowing } from "../src/library/filefollow";
import { resetPackageNotes } from "../src/library/packagenotes";
import { openPackageRoot } from "../src/library/packagestore";
import { DEFAULT_FORMAT_OPTIONS, type ExportFormatOptions } from "../src/lib/exportformats";
import { newArtboard, type FinalArtboard } from "../src/lib/svgBuilder/artboards";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newTemplate, type SheetTemplate } from "../src/lib/svgBuilder/templates";
import { sheetStateOf } from "../src/lib/svgBuilder/sheetstate";
import { discoverExportedItems } from "../src/lib/stockupload/discovery";
import { BUILDER_ARTBOARDS_KEY } from "../src/svgBuilder/artboardstore";
import { resetLibrarySent } from "../src/svgBuilder/actions/librarysource";
import { saveBuilderFormats } from "../src/svgBuilder/formatstore";
import { clearUploadNamesInMemory, setUploadName } from "../src/upload/uploadnamestore";
import { packageDb, type PackageDb } from "./helpers/packagedb";
import { settle, waitUntil } from "./helpers/quiet";
import { LIST_VIEW_KEYS } from "../src/state/listviewstore";
import { ICON_ASSET } from "./helpers/sheetpackage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("../src/batch/store", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/batch/store")>(),
  saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null),
}));

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';
const IDS = ["apple", "bread", "cake"], NOW = "2026-12-01T00:00:00.000Z";
const iconRow = (id: string) => ({
  id, name: `${id}_AI`, label: id, style: "base", category: "food", fingerprint: "24:3400", version: 1, title: "", description: "", tags: [],
  sourceRoot: "my_icons", sourcePath: `food/${id}_AI.svg`, approvedAt: "t", updatedAt: "t", svgBytes: SVG.length, exported: false, usedIn: [], usage: [],
  asset: { ...ICON_ASSET, id, base: id, label: id, category: "food", svgPath: `food/${id}_AI.svg`, svgName: `${id}_AI.svg`, fingerprint: "24:3400", metaPath: `food/${id}_AI.svg.json` },
});
const MARK = createHash("sha256").update(SVG).digest("hex").slice(0, 16);
// no banner and no captions: words need the browser's font outliner, which this test has not
const TEMPLATE = newTemplate(parseSheetConfig({ ...DEFAULT_CONFIG, banner: { ...DEFAULT_CONFIG.banner, position: "none" }, grid: { ...DEFAULT_CONFIG.grid, captions: false } }), [], NOW, "tpl-1");
const WITH_WORDS: SheetTemplate = { ...TEMPLATE, config: parseSheetConfig(DEFAULT_CONFIG) };
const [ONE, TWO, EMPTY] = [["art-1", IDS], ["art-2", ["bread"]], ["art-3", []]].reduce<FinalArtboard[]>((all, [id, placedIds]) =>
  [...all, newArtboard(TEMPLATE, all, { now: NOW, id: id as string, placedIds: placedIds as string[] })], []);
const ALL_ON: ExportFormatOptions = { ...DEFAULT_FORMAT_OPTIONS, expandText: false };

let host: HTMLDivElement, ui: Root, db: PackageDb, template = TEMPLATE;
let boards: FinalArtboard[] = [], icons: string[] = IDS, removed: Record<string, string> = {}, sentBoards: FinalArtboard[] = [];
const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const text = (id: string) => q(id)?.textContent ?? "";
const note = (id: string) => text(`builder-db-${id}`);
const says = (id: string, words: string) => waitUntil(() => note(id) === words, `the note says “${words}”`, 8000)
  .catch((e: Error) => { throw new Error(`${e.message}, it says “${note(id)}” · ${text("builder-toast")}`); });
async function click(id: string): Promise<void> {
  await waitUntil(() => q(id) !== null && (q(id) as HTMLButtonElement).disabled !== true, `${id} can be clicked`);
  await act(async () => { q(id)!.click(); });
  await settle(0);
}
function library(path: string): object | null {
  const answers: Record<string, object> = {
    "/library/status": { available: true, path: "x.sqlite", schema: 2, counts: { icons: 3, templates: 1, artboards: 3, usage: 0, packages: db.packages.size } },
    "/library/icons/list": { icons: icons.map(iconRow) }, "/library/icons/indexes": { indexes: {} },
    "/library/icons/svg": { svgs: Object.fromEntries(IDS.map((id) => [id, SVG])) },
    "/library/templates/list": { templates: [{ id: template.id, name: template.name, folder: null, json: template }] },
    "/library/artboards/list": { removed, artboards: boards.map((a) => ({ id: a.id, templateId: a.templateId, name: a.name, folder: null, json: a })) },
    "/library/templates/put": { saved: 1 }, "/library/artboards/put": { saved: 1 },
  };
  return answers[path] ?? null;
}
async function start(count = "3"): Promise<void> {
  host = document.createElement("div");
  document.body.appendChild(host);
  ui = createRoot(host);
  await act(async () => { ui.render(<Workbench />); });
  await click("tab-svg-builder");
  await click("builder-template-check-tpl-1"); // the artboards of the ticked templates are listed
  await waitUntil(() => q("builder-artboard-art-1") !== null && text("builder-library-count") === count, "the artboards are listed");
}

beforeEach(() => {
  localStorage.clear(); resetAppStore(); resetLibrarySent(); resetPackageNotes(); resetFileFollow(); clearUploadNamesInMemory();
  db = packageDb(library); template = TEMPLATE; boards = [ONE, TWO, EMPTY]; icons = IDS; removed = {}; sentBoards = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (String(url).endsWith("/library/artboards/put")) sentBoards.push(...(JSON.parse(String(init?.body)) as { items: Array<{ json: FinalArtboard }> }).items.map((i) => i.json));
    return db.fetch(url, init);
  }));
  stopFollowing(); // what the user saves by hand, and what the note says then; by itself: svg_builder_saves_itself
  setLibraryMode("database");
  saveBuilderFormats({ ...ALL_ON, includeSvg: false, includeEps: false }); // what the export makes does not matter: the database gets both
});
afterEach(async () => {
  await act(async () => { ui.unmount(); });
  host.remove();
  delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  vi.unstubAllGlobals();
});

describe("an artboard's row and the database", () => {
  it("not in it → saved with one click and no folder open → another file name → changed", async () => {
    await start();
    await says("art-1", "Not in DB · save"); await says("art-2", "Not in DB · save");
    await click("builder-db-art-1");
    await says("art-1", "✓ In DB");
    expect(note("art-2")).toBe("Not in DB · save");
    const saved = db.packages.get("art-1")!;
    expect(saved).toMatchObject({ kind: "sheet", id: "art-1" });
    expect(saved.exportDir).toMatch(/^_artboard_sheets\/\d{4}-\d\d\/[\d-]+\/.+\/artboard_01_.+\/export$/);
    expect(saved.svg).toContain("<svg");
    expect(atob(saved.epsBase64!)).toMatch(/^%!PS-Adobe/);
    expect(JSON.stringify(saved.sheet)).toContain("apple");
    expect(saved.record.icons).toEqual(Object.fromEntries(IDS.map((id) => [id, MARK]))); // the drawings it shows, as the database names them (2026-12-26)
    expect(JSON.stringify(saved)).not.toMatch(/data:image|iVBOR|\/9j\//); // no picture is stored
    // on 🗄 Database this is the export (2026-12-26): the date, and its icons count as used — in the database only
    await waitUntil(() => sentBoards.some((a) => a.id === "art-1"), "the artboard is sent", 6000);
    const sent = sentBoards.filter((a) => a.id === "art-1").at(-1)!;
    expect([Date.parse(sent.exportedAt ?? "") > 0, sent.folder, sent.countedIds]).toEqual([true, null, IDS]);
    expect(q("builder-artboard-exported-art-1")).not.toBeNull();
    expect(q("builder-artboard-exported-art-2")).toBeNull();
    expect(["apple", "bread"].map((id) => text(`builder-used-${id}`))).toEqual(["×1", "×1 +1"]); // bread is on art-2 too, not finished
    expect(localStorage.getItem(BUILDER_ARTBOARDS_KEY)).toBeNull();
    expect(text("builder-toast")).toBe("Saved 1 artboard to the database (SVG + EPS)");
    await waitUntil(() => / 1 packages /.test(text("library-mode-note")), "the top bar counts it", 4000);

    await act(async () => { setUploadName("art-1", "Food icons for menus", "x"); });
    await says("art-1", "↻ Changed · save to DB");
    await click("builder-db-art-1");
    await says("art-1", "✓ In DB");
    expect(db.packages.get("art-1")!.stem).toBe("Food_icons_for_menus");
  });

  it("the Upload tab draws the picture from the database: none is stored, its size is known", async () => {
    await start();
    await click("builder-db-art-2");
    await says("art-2", "✓ In DB");
    const opened = await openPackageRoot();
    if (!opened.ok) throw new Error(opened.reason);
    const found = await discoverExportedItems(opened.root);
    expect(found.items.map((i) => [i.id, i.files.raster?.ext, i.files.svg?.ext, i.files.eps?.ext])).toEqual([["art-2", "jpg", "svg", "eps"]]);
    const { jpeg } = db.packages.get("art-2")!.record;
    expect(jpeg.width / jpeg.height).toBeCloseTo(TEMPLATE.config.artboard.width / TEMPLATE.config.artboard.height, 1);
  });

  it("🗄 Save to DB takes the checked artboards, leaves alone what is there, and says on the row what could not be saved", async () => {
    await start();
    expect((q("builder-save-db") as HTMLButtonElement).disabled).toBe(true);
    await click("builder-db-art-2");
    await says("art-2", "✓ In DB");
    for (const id of ["art-1", "art-2", "art-3"]) await click(`builder-artboard-check-${id}`);
    expect(text("builder-save-db")).toBe("🗄 Save to DB (3)");
    await click("builder-save-db");
    await says("art-1", "✓ In DB");
    await says("art-3", "Not saved — it has no icons yet");
    expect(db.asked.filter((p) => p === "/library/packages/put")).toHaveLength(2);
    expect(text("builder-toast")).toBe("Saved 1 artboard to the database (SVG + EPS) · 1 already there · 1 not saved, the reason is on the row");
    expect(text("builder-export-progress-title")).toBe("Not every artboard was saved to the database");
    await click("builder-save-db");
    await waitUntil(() => /2 already there/.test(text("builder-toast")), "what is there is not made again");
    expect(db.asked.filter((p) => p === "/library/packages/put")).toHaveLength(2);
  });

  // 2026-12-26, user: "if icon deleted but was in artboard this artboard not valid any more and not allowed to export itself"
  it("an artboard with a deleted icon, or with icons that are not in the database, is not saved — and the others are", async () => {
    boards = [{ ...ONE, lost: { bread: { label: "Bread", at: NOW } } }, TWO, { ...EMPTY, placedIds: ["apple", "from_another_folder"] }];
    icons = ["apple", "cake"]; removed = { bread: "Bread" };
    await start("2");
    // art-1 said so in its own list; art-2 is told by the database: the icon was deleted while the builder was not open
    expect(text("builder-artboard-deleted-art-1")).toMatch(/^✗ \d+ empty cells: “Bread” was deleted$/);
    await waitUntil(() => /“Bread” was deleted/.test(text("builder-artboard-deleted-art-2")), "the database's word reaches the artboard");
    await waitUntil(() => sentBoards.some((a) => a.id === "art-2" && a.lost?.bread?.label === "Bread"), "…and is kept with it", 6000);
    expect(sentBoards.map((a) => a.id)).toEqual(["art-2"]);
    expect(q("builder-artboard-deleted-art-3")).toBeNull(); // not deleted, only not here
    for (const id of ["art-1", "art-2", "art-3"]) await click(`builder-artboard-check-${id}`);
    await click("builder-save-db");
    await says("art-1", "Not saved — “Bread” was deleted — put another icon there first");
    await says("art-2", "Not saved — “Bread” was deleted — put another icon there first");
    await says("art-3", "Not saved — 1 of its icons is not in the database");
    expect(db.packages.size).toBe(0);
  });

  it("an EPS that cannot be made is not saved half, and a database that does not answer says nothing on the rows", async () => {
    saveBuilderFormats({ ...ALL_ON, epsConverter: "inkscape" });
    await start();
    await click("builder-db-art-1");
    await waitUntil(() => note("art-1").startsWith("Not saved — EPS:"), `the reason is on the row: ${note("art-1")}`);
    expect(db.packages.size).toBe(0);
    db.down = true;
    resetPackageNotes();
    await act(async () => { setLibraryMode("folder"); });
    await settle(50);
    expect(q("builder-db-art-1")).toBeNull();
  });

  it("a sheet with words and “Expand text to fills” off: the row says what to switch on", async () => {
    template = WITH_WORDS;
    await start();
    await click("builder-db-art-1");
    await waitUntil(() => /“Expand text to fills” in ⚙ Export settings/.test(note("art-1")), `the way out is on the row: ${note("art-1")}`);
    expect(db.packages.size).toBe(0);
  });

  it("⇪ Export package on 🗄 Database makes the files into the database — no folder is opened", async () => {
    const picker = vi.fn(async () => { throw new Error("no folder in this test"); });
    (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = picker;
    await start();
    await click("builder-artboard-check-art-1");
    await click("builder-export-selected");
    await waitUntil(() => db.packages.has("art-1"), "the export reached the database", 8000).catch((e: Error) => { throw new Error(`${e.message} · ${text("builder-toast")} · ${text("builder-export-progress-title")} · ${db.asked.slice(-4).join(" ")}`); });
    await says("art-1", "✓ In DB");
    expect(db.packages.get("art-1")!.record.outputs.jpg).toMatchObject({ bytes: 0 });
    expect(db.packages.get("art-1")!.record.icons).toEqual(Object.fromEntries(IDS.map((id) => [id, MARK])));
    expect(picker).not.toHaveBeenCalled();
  });
});

describe("what makes an artboard's saved files old", () => {
  const BASE = { artboard: { ...ONE, placedIds: ["a"] }, template: TEMPLATE, assets: [ICON_ASSET], formats: ALL_ON, name: "sheet_v1" };
  const key = sheetStateOf(BASE);
  const look = (patch: Partial<SheetTemplate["config"]["artboard"]>): SheetTemplate => ({ ...TEMPLATE, config: { ...TEMPLATE.config, artboard: { ...TEMPLATE.config.artboard, ...patch } } });
  const words = { state: "accepted", title: "T", description: "D", tags: ["x"] } as unknown as FinalArtboard["metadata"];

  it.each([
    ["the template's look", { ...BASE, template: look({ background: "#123456" }) }],
    ["its icons", { ...BASE, artboard: { ...BASE.artboard, placedIds: [] } }],
    ["an icon that was drawn again", { ...BASE, assets: [{ ...ICON_ASSET, fingerprint: "11:2" }] }],
    ["its title", { ...BASE, artboard: { ...BASE.artboard, title: "Another" } }],
    ["its metadata", { ...BASE, artboard: { ...BASE.artboard, metadata: words } }],
    ["the file name", { ...BASE, name: "food_icons" }],
    ["how the files are made", { ...BASE, formats: { ...ALL_ON, rescaleArtboard: !ALL_ON.rescaleArtboard } }],
  ])("%s", (_what, now) => { expect(sheetStateOf(now)).not.toBe(key); });

  it("not: an export, the row's own name, empty cells at the end, another icon of the library, the picture's size", () => {
    const artboard = { ...BASE.artboard, name: "x", updated: "later", exportedAt: "later", countedIds: ["a"], folder: "f", placedIds: ["a", "~empty:1"] };
    expect(sheetStateOf({ ...BASE, artboard, assets: [ICON_ASSET, { ...ICON_ASSET, id: "b" }], formats: { ...ALL_ON, jpegMegapixels: 99, jpegQuality: 0.5, includeEps: !ALL_ON.includeEps } })).toBe(key);
  });
});

// 2026-12-30 (user): "add filter by status - changed" — ↻ Changed only: the artboards whose note says ↻ Changed.
describe("↻ Changed only in the Final artboards", () => {
  const rows = () => ["art-1", "art-2", "art-3"].filter((id) => q(`builder-artboard-${id}`) !== null);
  it("lists only the artboards changed since their save; N of M; the selection follows; remembered; empty says so", async () => {
    await start();
    await click("builder-db-art-1"); await says("art-1", "✓ In DB");
    await act(async () => { setUploadName("art-1", "Food icons for menus", "x"); });
    await says("art-1", "↻ Changed · save to DB");
    await click("builder-artboards-check-all");
    expect(text("builder-artboards-selected-count")).toBe("3 selected");
    await click("builder-artboard-changed-only");
    expect(rows()).toEqual(["art-1"]);
    expect(text("builder-artboard-filter-count")).toBe("1 of 3 shown");
    expect(text("builder-artboards-selected-count")).toBe("1 selected");
    expect(JSON.parse(localStorage.getItem(LIST_VIEW_KEYS.builderArtboards)!)).toMatchObject({ changedOnly: true });
    await click("builder-db-art-1");
    await waitUntil(() => rows().length === 0, "saved again: no longer changed");
    expect(text("builder-artboards-hint")).toMatch(/No artboard changed since it was saved/);
    await click("builder-artboard-clear-filters");
    expect((q("builder-artboard-changed-only") as HTMLInputElement).checked).toBe(false);
    expect(rows()).toEqual(["art-1", "art-2", "art-3"]);
  });
});
