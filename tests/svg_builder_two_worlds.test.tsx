// @vitest-environment happy-dom
// svg_builder_two_worlds.test.tsx — 📁 Folders and 🗄 Database each have their own templates and artboards (2026-12-26,
// docs/current/sor/library-db-sheets.md; user: "it all should be now available in the database switch with all the same
// templates and artboards but now exists in the database only. Leave the old approach with folder to the folders switch
// only"). The same sheet has the same id in both; what is changed on one side never reaches the other, nor a folder.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadHandles } from "../src/batch/store";
import Workbench from "../src/ui/Workbench";
import { getAppState, resetAppStore } from "../src/state/appstore";
import { setLibraryMode } from "../src/state/librarymode";
import { serializePairMeta } from "../src/lib/pairmeta";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newArtboard, type FinalArtboard } from "../src/lib/svgBuilder/artboards";
import { newTemplate, type SheetTemplate } from "../src/lib/svgBuilder/templates";
import { resetLibrarySent } from "../src/svgBuilder/actions/librarysource";
import { saveArtboardsToDb } from "../src/svgBuilder/actions/sheetdbsave";
import { BUILDER_ARTBOARDS_KEY } from "../src/svgBuilder/artboardstore";
import { lostSheets, resetLostSheets } from "../src/svgBuilder/lostsheets";
import { BUILDER_TEMPLATES_KEY } from "../src/svgBuilder/templatestore";
import { resetSheetWorld } from "../src/svgBuilder/sheetworld";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { pairFile } from "./helpers/pairfile";
import { svgVersion } from "./helpers/svgpair";
import { settle, waitUntil } from "./helpers/quiet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("../src/batch/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/batch/store")>();
  return { ...actual, saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) };
});

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';
const IDS = ["apple", "bread", "cake"], NOW = "2026-12-01T00:00:00.000Z";
const iconRow = (id: string) => ({
  id, name: `${id}_0B`, label: id, style: "base", category: "food", fingerprint: "24:3400", version: 1, title: "", description: "", tags: [],
  sourceRoot: "my_icons", sourcePath: `food/${id}_0B.svg`, approvedAt: "t", updatedAt: "t", svgBytes: SVG.length, exported: false, usedIn: [], usage: [],
  asset: { id, base: id, suffix: "", label: id, category: "food", tags: [], svgPath: `food/${id}_0B.svg`, svgName: `${id}_0B.svg`, version: 1, fingerprint: "24:3400", metaPath: `food/${id}_0B.svg.json`, approved: true },
});
const template = newTemplate(parseSheetConfig(DEFAULT_CONFIG), [], NOW, "tpl-1");
const sheet = (id: string, title: string, placedIds: string[]): FinalArtboard => ({ ...newArtboard(template, [], { now: NOW, id, placedIds }), name: `Sheet ${id}`, title });
/** The same two sheets on both sides: in the folder's world with the ids its folder gives, in the database with the database's. */
const FOLDER = [sheet("art-1", "FOLDER ONE", ["f_apple", "f_bread"]), sheet("art-2", "FOLDER TWO", ["f_cake"])];
const DATABASE = [sheet("art-1", "DATABASE ONE", ["apple", "bread"]), sheet("art-2", "DATABASE TWO", ["cake"])];

type Row = { id: string; json: unknown };
const rowOf = (j: SheetTemplate | FinalArtboard): Row => ({ id: j.id, json: j });
let db: { templates: Map<string, Row>; artboards: Map<string, Row> }, puts: Array<{ path: string; ids: string[]; remove: string[] }>, slow: Promise<void> | null;
function helper(): void {
  puts = []; slow = null;
  db = { templates: new Map([[template.id, rowOf(template)]]), artboards: new Map(DATABASE.map((a) => [a.id, rowOf(a)])) };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const at = new URL(url).pathname, body = init?.body === undefined ? {} : JSON.parse(String(init.body)) as { ids?: string[]; items?: Row[]; remove?: string[] };
    const [, kind, what] = /^\/library\/(templates|artboards)\/(put|list)$/.exec(at) ?? [];
    if (what === "put") {
      const list = db[kind as "templates"], items = body.items ?? [], remove = body.remove ?? [];
      for (const i of items) list.set(i.id, i);
      for (const id of remove) list.delete(id);
      puts.push({ path: kind, ids: items.map((i) => i.id), remove });
      return new Response(JSON.stringify({ ok: true, saved: items.length }), { status: 200 });
    }
    if (what === "list") { if (slow !== null) await slow; return new Response(JSON.stringify({ ok: true, [kind]: [...db[kind as "templates"].values()] }), { status: 200 }); }
    const answers: Record<string, unknown> = {
      "/library/status": { ok: true, available: true, path: "x.sqlite", schema: 8, counts: { icons: 3, templates: 1, artboards: 2, usage: 0 } },
      "/library/icons/list": { ok: true, icons: IDS.map(iconRow) }, "/library/icons/indexes": { ok: true, indexes: {} }, "/library/icons/put": { ok: true, saved: 3 },
      "/library/icons/svg": { ok: true, svgs: Object.fromEntries((body.ids ?? []).map((id) => [id, SVG])) },
    };
    return new Response(JSON.stringify(answers[at] ?? { reason: "not found" }), { status: answers[at] === undefined ? 404 : 200 });
  }));
}

let host: HTMLDivElement, ui: Root;
const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const text = (id: string) => q(id)?.textContent ?? "";
const click = async (id: string) => {
  await waitUntil(() => q(id) !== null, `element ${id}`);
  await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await settle(0);
};
const shows = (title: string) => waitUntil(() => text("builder-sheet-title") === title, `the stage shows ${title}`, 6000).catch((e: Error) => { throw new Error(`${e.message}; it shows ${text("builder-sheet-title")} · ${text("builder-toast")}`); });
const onStage = () => getAppState().builder.checked.filter((id) => !id.startsWith("~empty:"));
const kept = () => localStorage.getItem(BUILDER_ARTBOARDS_KEY);
const inDatabase = (id: string) => db.artboards.get(id)?.json as FinalArtboard | undefined;

async function start(): Promise<void> {
  host = document.createElement("div");
  document.body.appendChild(host);
  ui = createRoot(host);
  act(() => { ui.render(<Workbench />); });
  await click("tab-svg-builder");
}
/** The artboard is opened from the list. */
async function openSheet(id: string): Promise<void> {
  await click("builder-template-check-tpl-1");
  await click(`builder-artboard-${id}`);
}
const toDatabase = async () => { await click("library-mode-database"); await waitUntil(() => text("builder-library-count") === "3", "the database is loaded", 6000); };
const toFolders = async () => { await click("library-mode-folder"); await waitUntil(() => text("builder-library-count") === "0", "back on Folders", 6000); };

beforeEach(() => {
  localStorage.clear(); resetAppStore(); resetLibrarySent(); resetSheetWorld(); resetLostSheets(); helper();
  localStorage.setItem(BUILDER_TEMPLATES_KEY, JSON.stringify([template]));
  localStorage.setItem(BUILDER_ARTBOARDS_KEY, JSON.stringify(FOLDER));
  (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = async () => { throw new Error("no folder in this test"); };
});
afterEach(() => {
  act(() => ui.unmount());
  host.remove();
  delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  vi.unstubAllGlobals();
});

describe("Folders and Database have their own sheets", () => {
  it("the switch exchanges the lists and the open sheet; neither side writes over the other", async () => {
    await start();
    await openSheet("art-1");
    await shows("FOLDER ONE");
    const before = kept(), beforeDb = JSON.stringify([...db.artboards]);
    await toDatabase();
    await shows("DATABASE ONE");
    expect(onStage()).toEqual(["apple", "bread"]);
    await settle(1300); // Auto-save and the send both had their pause
    expect(kept()).toBe(before);
    expect(JSON.stringify([...db.artboards])).toBe(beforeDb);
    expect(puts).toEqual([]);
    await toFolders();
    await shows("FOLDER ONE");
    expect(onStage()).toEqual(["f_apple", "f_bread"]);
    await settle(1300);
    expect(kept()).toBe(before);
    expect(puts).toEqual([]);
  });

  it("a slow answer never lets the folder's lists into the database", async () => {
    await start();
    let answer: () => void = () => undefined;
    slow = new Promise((r) => { answer = r; });
    await click("library-mode-database");
    await settle(900);
    expect(puts).toEqual([]);
    await act(async () => { answer(); });
    await click("builder-template-check-tpl-1");
    await waitUntil(() => q("builder-artboard-art-2") !== null, "the lists are there");
    await settle(600);
    expect(puts).toEqual([]);
  });

  it("a change on Database is in the database only, a change on Folders in the folder's list only", async () => {
    await start();
    await openSheet("art-2");
    await toDatabase();
    const before = kept();
    await click("builder-artboard-remove-art-1");
    await waitUntil(() => inDatabase("art-1") === undefined, "it left the database", 6000);
    expect(kept()).toBe(before);
    await toFolders();
    await waitUntil(() => q("builder-artboard-art-1") !== null, "the folder's list still has it");
    await click("builder-artboard-remove-art-2");
    await waitUntil(() => !(kept() ?? "").includes('"art-2"'), "it left the folder's list");
    await settle(600);
    expect(inDatabase("art-2")).toMatchObject({ title: "DATABASE TWO" });
  });

  it("an edit that was not saved yet stays with its own side", async () => {
    await start();
    await openSheet("art-1");
    await toDatabase();
    await shows("DATABASE ONE");
    await click("builder-asset-cake"); // on the stage only: Auto-save has not run
    const now = onStage();
    expect(now).not.toEqual(["apple", "bread"]);
    await toFolders();
    await shows("FOLDER ONE");
    await waitUntil(() => JSON.stringify(inDatabase("art-1")?.placedIds.filter((x) => !x.startsWith("~empty:"))) === JSON.stringify(now), "the database has the edit", 6000);
    expect((JSON.parse(kept() ?? "[]") as FinalArtboard[])[0].placedIds).toEqual(FOLDER[0].placedIds);
  });

  it("after a restart on Database its sheets are there and the open one is open; the folder's list is untouched", async () => {
    await start();
    await openSheet("art-1");
    await toDatabase();
    await shows("DATABASE ONE");
    const before = kept();
    act(() => ui.unmount()); host.remove();
    await start();
    await waitUntil(() => text("builder-library-count") === "3", "the database is loaded again", 6000);
    await shows("DATABASE ONE");
    await waitUntil(() => getAppState().builder.editingArtboardId === "art-1", "it is open");
    expect(onStage()).toEqual(["apple", "bread"]);
    await settle(1300);
    expect(kept()).toBe(before);
    expect(puts).toEqual([]);
  });

  it("the switch turned while the builder was not open yet: the stage is not mixed with the other side's icons", async () => {
    await start();
    await openSheet("art-1");
    await shows("FOLDER ONE");
    act(() => ui.unmount()); host.remove();
    setLibraryMode("database");
    await start();
    await shows("DATABASE ONE");
    await waitUntil(() => JSON.stringify(onStage()) === '["apple","bread"]', "its own icons are on the stage", 6000);
    await settle(1300);
    expect(puts).toEqual([]);
  });

  it("a step of the other side is not undone here, and it says where", async () => {
    await start();
    await openSheet("art-1");
    await click("builder-artboard-remove-art-2");
    await waitUntil(() => !(kept() ?? "").includes('"art-2"'), "removed on Folders");
    const before = kept();
    await toDatabase();
    await click("builder-undo");
    await settle(600);
    expect(puts).toEqual([]);
    expect(kept()).toBe(before);
    await toFolders();
    await click("builder-undo");
    await waitUntil(() => (kept() ?? "").includes('"art-2"'), "undone where it was done", 6000);
  });
});

describe("the finished files in the database belong to the database's sheets", () => {
  it("on Folders no row offers to save there and the header has no button; on Database both do", async () => {
    await start();
    await openSheet("art-1");
    await settle(200);
    expect(q("builder-save-db")).toBeNull();
    expect(host.querySelectorAll('[data-testid^="builder-db-"]')).toHaveLength(0);
    await toDatabase();
    await waitUntil(() => q("builder-save-db") !== null, "the header offers it on Database");
    await toFolders();
    await waitUntil(() => q("builder-save-db") === null, "gone again on Folders");
    expect(puts).toEqual([]);
  });

  it("asked for all the same on Folders, nothing is made or sent and it says where to do it", async () => {
    const said: string[] = [], refuse = vi.fn(), ctx = { model: { artboards: FOLDER, templates: [template] }, assets: [], say: (t: string) => { said.push(t); }, dispatch: refuse };
    helper();
    await saveArtboardsToDb((() => ctx) as unknown as Parameters<typeof saveArtboardsToDb>[0], ["art-1"]);
    expect(said.join(" ")).toMatch(/switch to 🗄 Database/);
    expect(fetch).not.toHaveBeenCalled();
    expect(refuse).not.toHaveBeenCalled();
  });
});

describe("the rest of the app on Database", () => {
  it("no file is written into the folder the app remembers", async () => {
    const root = new FakeDir("my_folder");
    vi.mocked(loadHandles).mockImplementation(async () => ({ source: root as never }));
    await start();
    await toDatabase();
    expect(q("builder-open-folder")).toBeNull();
    await click("builder-template-check-tpl-1");
    await click("builder-template-add-artboard-tpl-1");
    await waitUntil(() => db.artboards.size === 3, "the new sheet is in the database", 6000);
    await settle(1300);
    expect([...root.children.keys()]).toEqual([]);
    vi.mocked(loadHandles).mockImplementation(async () => null);
    expect(["builder-register", "builder-import-library", "builder-auto-register"].map(q)).toEqual([null, null, null]); // nothing to register or to import there (2026-12-30)
  });

  it("a note “an icon was deleted” of the folder's list holds nothing back on Database", async () => {
    localStorage.setItem(BUILDER_ARTBOARDS_KEY, JSON.stringify([{ ...FOLDER[0], lost: { f_apple: { label: "Apple", at: NOW } } }, FOLDER[1]]));
    host = document.createElement("div"); ui = createRoot(host);
    expect([...lostSheets().keys()]).toEqual(["art-1"]);
    setLibraryMode("database");
    expect([...lostSheets().keys()]).toEqual([]);
    setLibraryMode("folder");
    expect([...lostSheets().keys()]).toEqual(["art-1"]);
  });

  it("🗄 Import leaves the sheets the database has as they are and says so", async () => {
    const root = new FakeDir("my_icons"), dir = new FakeDir("icons");
    root.children.set("icons", dir);
    const meta = serializePairMeta(pairFile("icons", "apple_AI.png", { versions: [svgVersion("icons/apple_AI.svg", { version: 1, review: "approved" })] }));
    dir.children.set("apple_AI.png", new FakeFile("apple_AI.png", 20, 3100, "ai"));
    dir.children.set("apple_AI.svg", new FakeFile("apple_AI.svg", SVG.length, 3400, SVG));
    dir.children.set("apple_AI.svg.json", new FakeFile("apple_AI.svg.json", meta.length, 3500, meta));
    (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = async () => root;
    localStorage.setItem(BUILDER_ARTBOARDS_KEY, JSON.stringify([...FOLDER, sheet("art-3", "NEW", ["f_apple"])]));
    await start();
    await click("builder-open-folder");
    await waitUntil(() => text("builder-library-count") === "1", "library scanned");
    await click("builder-import-library");
    await waitUntil(() => /1 artboard saved/.test(text("builder-toast")), "the import is done", 6000).catch((e: Error) => { throw new Error(`${e.message}: ${text("builder-toast")}`); });
    expect(text("builder-toast")).toMatch(/2 artboards, 1 template in it already/);
    expect(puts.filter((p) => p.path === "artboards").flatMap((p) => p.ids)).toEqual(["art-3"]);
    expect(inDatabase("art-1")).toMatchObject({ title: "DATABASE ONE" });
  });
});
