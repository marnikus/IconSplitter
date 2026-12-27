// @vitest-environment happy-dom
// svg_builder_saves_no_icons.test.tsx — the SVG builder sends its templates and artboards to the database, never icons; the
// one icon it saves is one that is edited on a sheet, and it says so (2026-12-27, docs/current/sor/library-icon-edit.md;
// user: "in SVG builder we do not save icons! It only saves the artboards and temps… the only way: the user edits the icon in
// the sheet and saves it. Then it will be re-saved in the DB and it tells the user about it"). The real database code answers.
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { newArtboard } from "../src/lib/svgBuilder/artboards";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import { resetAppStore } from "../src/state/appstore";
import { setLibraryMode } from "../src/state/librarymode";
import { resetLibrarySent } from "../src/svgBuilder/actions/librarysource";
import { applyBuilderSvgEdit, saveIconEdit } from "../src/svgBuilder/iconedit";
import { saveArtboards } from "../src/svgBuilder/artboardstore";
import { saveTemplates } from "../src/svgBuilder/templatestore";
import { resetSheetWorld } from "../src/svgBuilder/sheetworld";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { settle, waitUntil } from "./helpers/quiet";
import { ICON_ASSET } from "./helpers/sheetpackage";
import { startStateHelper, type StateHelper } from "./helpers/statedb";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let folder: FakeDir | null = null;
vi.mock("../src/batch/store", async (importOriginal) => ({ ...await importOriginal<typeof import("../src/batch/store")>(), saveHandles: vi.fn(async () => undefined),
  loadHandles: vi.fn(async () => (folder === null ? null : { source: folder })) }));

const svg = (d: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const OLD = svg("M3 3h18v18H3z"), NEW = svg("M4 4h16v16H4z"), OTHER = svg("M9 9h2v2H9z"), NOW = "2026-12-01T00:00:00.000Z";
const icon = (id: string) => ({ id, name: id, label: id, style: "base", category: "food", svg: OLD, version: 3, fingerprint: "24:1", title: `Title of ${id}`, tags: ["food"], sourceRoot: "icons", sourcePath: `food/${id}.svg`,
  pair: { kept: "pair" }, exportRecord: null, index: null, usage: [{ artboardId: "art-9", at: NOW }],
  asset: { ...ICON_ASSET, id, base: id, label: id, category: "food", version: 3, fingerprint: "24:1", svgPath: `food/${id}.svg`, svgName: `${id}.svg`, metaPath: `food/${id}.svg.json` } });
const TEMPLATE = newTemplate(parseSheetConfig({ ...DEFAULT_CONFIG, grid: { ...DEFAULT_CONFIG.grid, captions: false } }), [], NOW, "tpl-1");
const board = (id: string, placedIds: string[]) => ({ ...newArtboard(TEMPLATE, [], { now: NOW, id, placedIds }), name: id });

let db: StateHelper, host: HTMLDivElement, ui: Root;
const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const text = (id: string) => q(id)?.textContent ?? "";
const click = async (id: string) => { await waitUntil(() => q(id) !== null && (q(id) as HTMLButtonElement).disabled !== true, `${id} can be clicked`); await act(async () => { q(id)!.click(); }); await settle(0); };
const calls = (url: string) => db.calls.filter((c) => c.url === url);
const drawing = async (id: string) => ((await db.post("/library/icons/svg", { ids: [id] })).svgs as Record<string, string>)[id];
const said = (what: RegExp) => waitUntil(() => what.test(text("builder-toast")), `said: ${what} — ${text("builder-toast")}`, 5000);
async function start(): Promise<void> {
  host = document.createElement("div"); document.body.append(host); ui = createRoot(host);
  await act(async () => { ui.render(<Workbench />); });
  await click("tab-svg-builder");
}

beforeEach(() => {
  localStorage.clear(); folder = null;
  resetAppStore(); resetLibrarySent(); resetSheetWorld();
  db = startStateHelper();
});
afterEach(async () => {
  await act(async () => { ui.unmount(); }); host.remove();
  setLibraryMode("folder"); await db.close(); vi.unstubAllGlobals();
});

describe("🗄 Import templates and artboards to database", () => {
  it("sends the templates and artboards the database does not have, and no icon — no folder needs to be scanned", async () => {
    saveTemplates([TEMPLATE]); saveArtboards([board("art-1", ["apple", "bread"]), board("art-2", ["bread"])]);
    await db.post("/library/icons/put", { icons: [icon("bread")] });
    await start();
    expect(text("builder-import-library")).toBe("🗄 Import templates and artboards to database");
    await click("builder-import-library");
    await said(/^Database: 1 template, 2 artboards saved/);
    expect(text("builder-toast")).toMatch(/1 icon on them is not in the database: approve it in Generate SVG/);
    expect(calls("/library/icons/put")).toEqual([]);
    await click("builder-import-library");
    await said(/2 artboards, 1 template in it already: they stay as they are there/);
  });

  it("the help of ⚙ Databases says where icons are saved, and that the builder saves sheets", async () => {
    await start();
    await click("library-databases-open");
    await waitUntil(() => q("library-db-help") !== null, "the help is there");
    expect(text("library-db-help")).toMatch(/Generate SVG: .*✓ Approve/);
    expect(text("library-db-help")).toMatch(/SVG builder: 🗄 Import templates and artboards to database\. It saves no icons/);
  });
});

describe("an icon edited on a sheet, on 🗄 Database", () => {
  const edit = (after: string, push: (e: { before: unknown; after: unknown }) => void = () => undefined) => saveIconEdit({ id: "apple", svgPath: "food/apple.svg", label: "apple", before: OLD, after, push });
  const ready = async () => {
    await db.post("/library/icons/put", { icons: [icon("apple"), icon("bread")] });
    await db.post("/library/templates/put", { items: [{ id: TEMPLATE.id, name: TEMPLATE.name, folder: null, json: TEMPLATE }] });
    await db.post("/library/artboards/put", { items: [board("art-1", ["apple", "bread"]), board("art-2", ["apple"])].map((a) => ({ id: a.id, templateId: a.templateId, name: a.name, folder: null, exportedAt: null, json: a })) });
    setLibraryMode("database");
    await start();
    await said(/2 approved icons loaded/);
    db.calls.length = 0;
  };

  it("is saved in the database with no folder open, all else of it stays, and the user is told", async () => {
    await ready();
    await act(async () => { expect(await edit(NEW)).toBe(true); });
    await said(/“apple” is saved in the database — 2 artboards show the new drawing/);
    expect(await drawing("apple")).toBe(NEW);
    const [now] = (await db.post("/library/icons/list", { ids: ["apple"] })).icons as Array<Record<string, unknown>>;
    expect(now).toMatchObject({ title: "Title of apple", tags: ["food"], version: 3, usage: [{ artboardId: "art-9", at: NOW }] });
    expect((await db.post("/library/icons/docs", { id: "apple" })).docs).toMatchObject({ pair: { kept: "pair" } });
    expect(await drawing("bread")).toBe(OLD);
  });

  it("Undo puts the drawing before the edit back into the database", async () => {
    await ready();
    const steps: Array<{ before: unknown; after: unknown }> = [];
    await act(async () => { await edit(NEW, (e) => { steps.push(e); }); });
    await said(/2 artboards show the new drawing/);
    await act(async () => { expect(await applyBuilderSvgEdit(steps[0].before)).toBe(true); });
    expect(await drawing("apple")).toBe(OLD);
  });

  it("its file is written too when an open folder has this very drawing — a file with another drawing stays", async () => {
    folder = new FakeDir("icons");
    const food = new FakeDir("food"), file = (name: string) => food.children.get(name) as FakeFile;
    food.children.set("apple.svg", new FakeFile("apple.svg", OLD.length, 1, OLD)); food.children.set("bread.svg", new FakeFile("bread.svg", OTHER.length, 1, OTHER));
    folder.children.set("food", food);
    await ready();
    await act(async () => { await edit(NEW); });
    expect(file("apple.svg").text).toBe(NEW);
    await act(async () => { expect(await saveIconEdit({ id: "bread", svgPath: "food/bread.svg", label: "bread", before: OLD, after: NEW, push: () => undefined })).toBe(true); });
    expect([await drawing("bread"), file("bread.svg").text]).toEqual([NEW, OTHER]);
  });

  it("not saved: it says why, records nothing, and the editor can stay open", async () => {
    await ready();
    db.down = true;
    const push = vi.fn();
    await act(async () => { expect(await edit(NEW, push)).toBe(false); });
    await said(/The edited icon was not saved in the database — the helper is not running/);
    expect(push).not.toHaveBeenCalled();
  });
});
