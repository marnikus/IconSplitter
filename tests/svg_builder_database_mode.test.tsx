// @vitest-environment happy-dom
// svg_builder_database_mode.test.tsx — the SVG builder working from the library
// database (2026-12-18, stage 2 of docs/current/sor/library-db.md; user: "in
// sheets' icons it starts using only information from the DB… templates saved
// in the DB immediately after creating or changing"). With the top bar's switch
// on Database and NO folder opened: the icon list and the SVG code come from
// the helper, a sheet is composed, a saved template is sent to the database at
// once, the database's own templates are shown, and turning back to Folders
// lets the database's library go.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { resetAppStore } from "../src/state/appstore";
import { setLibraryMode } from "../src/state/librarymode";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newArtboard } from "../src/lib/svgBuilder/artboards";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import { announceLibraryChanged, type LibraryNews } from "../src/library/approvalsync";
import { announceSvgReviews, applySvgReviewPatch } from "../src/svg/reviewundo";
import { resetLibrarySent } from "../src/svgBuilder/actions/librarysource";
import { resetGroups } from "../src/library/groupstore";
import { BUILDER_ARTBOARDS_KEY } from "../src/svgBuilder/artboardstore";
import { BUILDER_TEMPLATES_KEY } from "../src/svgBuilder/templatestore";
import { settle, waitUntil } from "./helpers/quiet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("../src/batch/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/batch/store")>();
  return { ...actual, saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) };
});

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';
const IDS = ["apple", "bread", "cake"];
const rowOf = (id: string) => ({
  id, name: `${id}_AI`, label: id, style: "base", category: "food", fingerprint: "24:3400", version: 1, title: "", description: "", tags: [],
  sourceRoot: "my_icons", sourcePath: `food/${id}_AI.svg`, approvedAt: "t", updatedAt: "t", svgBytes: SVG.length, exported: false, usedIn: [], usage: [],
  asset: { id, base: id, suffix: "", label: id, category: "food", tags: [], svgPath: `food/${id}_AI.svg`, svgName: `${id}_AI.svg`, version: 1, fingerprint: "24:3400", metaPath: `food/${id}_AI.svg.json`, approved: true },
});

type Call = { path: string; body: Record<string, unknown> };
let calls: Call[] = [];
let dbTemplates: unknown[] = [];
let dbIds: string[] = IDS;
/** Icons that were drawn anew: id → [version, the drawing]. */
let redrawn: Record<string, [number, string]> = {};
const nowOf = (id: string) => { const row = rowOf(id), r = redrawn[id]; return r === undefined ? row : { ...row, version: r[0], fingerprint: `24:${r[0]}`, asset: { ...row.asset, version: r[0], fingerprint: `24:${r[0]}` } }; };
let dbArtboards: unknown[] = [];
function helper(): void {
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const at = new URL(url).pathname;
    if (!at.startsWith("/library/")) return new Response(JSON.stringify({ data: [] }), { status: 200 });
    const body = init?.body === undefined ? {} : JSON.parse(String(init.body)) as Record<string, unknown>;
    calls.push({ path: at, body });
    const answers: Record<string, unknown> = {
      "/library/status": { ok: true, available: true, path: "x.sqlite", schema: 2, counts: { icons: dbIds.length, templates: dbTemplates.length, artboards: 0, usage: 0 } },
      "/library/icons/list": { ok: true, icons: dbIds.filter((id) => (body.ids as string[] | undefined)?.includes(id) ?? true).map(nowOf) },
      "/library/icons/indexes": { ok: true, indexes: {} },
      "/library/icons/svg": { ok: true, svgs: Object.fromEntries(((body.ids as string[] | undefined) ?? []).map((id) => [id, redrawn[id]?.[1] ?? SVG])) },
      "/library/icons/remove": { ok: true, removed: 1 },
      "/library/templates/list": { ok: true, templates: dbTemplates },
      "/library/artboards/list": { ok: true, artboards: dbArtboards },
      "/library/templates/put": { ok: true, saved: 1 },
      "/library/artboards/put": { ok: true, saved: 0 },
      "/library/groups/list": { ok: true, groups: [{ id: 0, name: "Ungrouped", count: dbIds.length - 1 }, { id: 4, name: "Bakery", count: 1 }] },
    };
    return new Response(JSON.stringify(answers[at] ?? { reason: "not found" }), { status: answers[at] === undefined ? 404 : 200 });
  }));
}

let host: HTMLDivElement;
let ui: Root;
const q = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => q(id)?.textContent ?? "";
const click = async (id: string) => {
  await waitUntil(() => q(id) !== null, `element ${id}`);
  await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await settle(0);
};
async function start(): Promise<void> {
  (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = async () => { throw new Error("no folder is opened in this test"); };
  host = document.createElement("div");
  document.body.appendChild(host);
  ui = createRoot(host);
  act(() => { ui.render(<Workbench />); });
  await click("tab-svg-builder");
}

beforeEach(() => { localStorage.clear(); resetAppStore(); resetLibrarySent(); resetGroups(); dbTemplates = []; dbArtboards = []; dbIds = IDS; redrawn = {}; helper(); });
afterEach(() => {
  act(() => ui.unmount());
  host.remove();
  delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  vi.unstubAllGlobals();
});

describe("the SVG builder on Database", () => {
  it("lists the database's icons and composes a sheet from its SVG code — no folder is opened", async () => {
    setLibraryMode("database");
    await start();
    await waitUntil(() => text("builder-library-count") === "3", "the database's icons are listed");
    await waitUntil(() => q("builder-artboard") !== null, "a sheet is composed");
    const fetched = calls.filter((c) => c.path === "/library/icons/svg").flatMap((c) => c.body.ids as string[]);
    expect([...new Set(fetched)].sort()).toEqual(IDS);
    expect(text("builder-toast")).toMatch(/Database: 3 approved icons loaded/);
  });

  it("an empty database says so, and never asks to approve icons again by hand (2026-12-30)", async () => {
    setLibraryMode("database");
    dbIds = [];
    await start();
    await waitUntil(() => /The database has no icons yet/.test(text("builder-toast")), `the empty database is said (“${text("builder-toast")}”)`);
    expect(text("builder-toast")).not.toMatch(/Approve|open their folder/i);
  });

  it("a saved template goes to the database at once", async () => {
    setLibraryMode("database");
    await start();
    await waitUntil(() => q("builder-artboard") !== null, "a sheet is composed");
    await click("builder-template-save");
    await waitUntil(() => calls.some((c) => c.path === "/library/templates/put"), "the template was sent", 6000);
    const put = calls.find((c) => c.path === "/library/templates/put")!.body as { items: Array<{ id: string; json: { id: string } }>; remove: string[] };
    expect(put.items.map((t) => t.json.id)).toEqual([put.items[0].id]);
    expect(q(`builder-template-${put.items[0].id}`)).not.toBeNull();
    expect(put.remove).toEqual([]);
    expect(localStorage.getItem(BUILDER_TEMPLATES_KEY)).toBeNull(); // the list of 📁 Folders does not get it (2026-12-26)
  });

  it("the database's own templates are the ones shown", async () => {
    const kept = newTemplate(parseSheetConfig(DEFAULT_CONFIG), [], "2026-12-01T00:00:00.000Z", "tpl-db");
    dbTemplates = [{ id: kept.id, name: kept.name, folder: null, json: kept }];
    setLibraryMode("database");
    await start();
    await waitUntil(() => q(`builder-template-${kept.id}`) !== null, "the database's template is listed");
    expect(calls.some((c) => c.path === "/library/templates/put")).toBe(false); // what came from the database is not sent back
  });

  it("the icon library has the Group filter and Move to group…, never a folder filter (2026-12-30)", async () => {
    dbIds = IDS;
    setLibraryMode("database");
    await start();
    await waitUntil(() => text("builder-library-count") === "3" && q("builder-filter-group") !== null, "the group bar");
    expect([q("builder-filter-folder"), q("builder-move-group") !== null]).toEqual([null, true]);
    const tiles = () => host.querySelectorAll("[data-testid^='builder-asset-']").length;
    await click("builder-filter-group");
    await waitUntil(() => q("builder-filter-group-opt-4") !== null, "the groups are offered");
    await act(async () => { q("builder-filter-group-opt-4")!.click(); });
    await waitUntil(() => tiles() === 0, "no icon is in Bakery");
    await act(async () => { q("builder-filter-group-opt-4")!.click(); });
    await waitUntil(() => tiles() === 3, "all again");
  });

  it("on Folders nothing is asked of the database, and turning the switch lets the database's library go", async () => {
    await start();
    await settle(0);
    expect(calls.filter((c) => c.path !== "/library/status")).toEqual([]);
    expect(text("builder-library-count")).toBe("0");
    await click("library-mode-database");
    await waitUntil(() => text("builder-library-count") === "3", "Database: the icons are listed");
    await click("library-mode-folder");
    await waitUntil(() => text("builder-library-count") === "0", "Folders: the database's icons are gone");
  });

  // 2026-12-22, user: "it not let me use folders"
  // 2026-12-28, user: "in DB mode it does not use any folder any more. It uses folders only in folders mode"
  it("no folder can be opened: the row names the database, an empty one says how to go on", async () => {
    dbIds = [];
    setLibraryMode("database");
    await start();
    await waitUntil(() => /no icons yet/.test(text("builder-toast")), "the empty database is said");
    expect(q("builder-open-folder")).toBeNull();
    await waitUntil(() => /x\.sqlite.*is empty.*📁 Folders/.test(text("builder-database-row")), "how to go on");
    await click("library-mode-folder");
    expect(q("builder-open-folder")).not.toBeNull();
    expect(q("builder-database-row")).toBeNull();
  });

  // 2026-12-25, user: "after changing or deleting icons it start rereading reloading icons from the DB again? why"
  const listed = () => calls.filter((c) => c.path === "/library/icons/list").length;
  const tell = async (news: LibraryNews) => { await act(async () => { announceLibraryChanged(news); }); await settle(150); };
  const lastAsked = () => calls.filter((c) => c.path === "/library/icons/list").at(-1)?.body.ids;
  it("while another tab is shown a decision loads nothing; the builder asks once, for these icons only, when it is come back to", async () => {
    setLibraryMode("database");
    await start();
    await waitUntil(() => q("builder-artboard") !== null, "a sheet is composed");
    await click("tab-batch"); // Generate SVG and the upload tabs have lists of their own
    const svgsRead = () => calls.filter((c) => c.path === "/library/icons/svg").length, before = svgsRead();
    expect(listed()).toBe(1);
    dbIds = [...IDS, "date"];
    await tell({ saved: ["date"], removed: [] }); await tell({ saved: [], removed: ["egg"] }); await tell({ saved: ["date"], removed: [] });
    expect(listed()).toBe(1);
    await click("tab-svg-builder");
    await waitUntil(() => text("builder-library-count") === "4", "the new icon is there");
    expect(listed()).toBe(2);
    expect(lastAsked()).toEqual(["date"]);
    await settle(200);
    expect(calls.filter((c) => c.path === "/library/icons/svg").slice(before).flatMap((c) => c.body.ids as string[]).filter((id) => IDS.includes(id))).toEqual([]); // what it has is not read again
    await click("tab-batch"); await click("tab-svg-builder"); await settle(150);
    expect(listed()).toBe(2);
  });

  it("shown, it follows a saved icon at once; a removed one it no longer lists is no reason to load", async () => {
    setLibraryMode("database");
    await start();
    await waitUntil(() => q("builder-artboard") !== null, "a sheet is composed");
    await tell({ saved: [], removed: ["egg"] });
    expect(listed()).toBe(1);
    dbIds = [...IDS, "date"];
    await tell({ saved: ["date"], removed: [] });
    await waitUntil(() => text("builder-library-count") === "4", "the new icon is there");
    expect(listed()).toBe(2);
  });

  // 2026-12-26, user: "if in sheet artboard is an icon I change to new version, does it change automatically in this sheet artboard?"
  it("an icon with a new version is drawn new on every artboard at once: only this icon is read, the artboards stay as they are", async () => {
    const tpl = newTemplate(parseSheetConfig(DEFAULT_CONFIG), [], "2026-12-01T00:00:00.000Z", "tpl-db");
    dbTemplates = [{ id: tpl.id, name: tpl.name, folder: null, json: tpl }];
    dbArtboards = [["art-1", ["apple", "bread"]], ["art-2", ["cake", "apple"]], ["art-3", ["bread"]]].map(([id, placedIds]) => {
      const json = newArtboard(tpl, [], { now: "2026-12-01T00:00:00.000Z", id: id as string, placedIds: placedIds as string[] });
      return { id, templateId: tpl.id, name: json.name, folder: null, exportedAt: null, uploadName: null, json };
    });
    setLibraryMode("database");
    await start();
    await click(`builder-template-${tpl.id}`);
    await click("builder-artboard-art-1");
    const stage = () => q("builder-artboard")?.querySelector(".bld-artboard-svg")?.shadowRoot?.innerHTML ?? "", picture = (id: string) => decodeURIComponent(q(`builder-artboard-preview-${id}`)?.getAttribute("src") ?? "");
    await waitUntil(() => stage().includes("<path") && picture("art-2").includes("<path"), "the artboard is drawn");
    expect(stage()).not.toContain("<ellipse");
    const kept = localStorage.getItem(BUILDER_ARTBOARDS_KEY);
    calls = [];
    redrawn = { apple: [2, SVG.replace(/<path.*\/>/, '<ellipse cx="12" cy="12" rx="9" ry="7"/>')] };
    await tell({ saved: ["apple"], removed: [] });
    await waitUntil(() => stage().includes("<ellipse"), "the open artboard shows the new drawing");
    await waitUntil(() => picture("art-1").includes("<ellipse") && picture("art-2").includes("<ellipse"), "so do the pictures of both artboards that have it");
    expect(picture("art-3")).not.toContain("<ellipse");
    await waitUntil(() => /“apple” .*2 artboards/.test(text("builder-toast")), "it is said where");
    expect(calls.filter((c) => c.path.startsWith("/library/icons/")).map((c) => [c.path, c.body.ids])).toEqual([["/library/icons/list", ["apple"]], ["/library/icons/indexes", ["apple"]], ["/library/icons/svg", ["apple"]]]);
    expect(localStorage.getItem(BUILDER_ARTBOARDS_KEY)).toBe(kept);
  });

  it("an approval is not loaded before it is in the database", async () => {
    setLibraryMode("database");
    await start();
    await waitUntil(() => text("builder-library-count") === "3", "the icons are listed");
    await act(async () => { announceSvgReviews([{ id: "date", review: "approved" }]); });
    await settle(150);
    expect(listed()).toBe(1);
  });

  it("a declined icon leaves the builder, which goes on working from the database", async () => {
    setLibraryMode("database");
    await start();
    await waitUntil(() => q("builder-artboard") !== null, "a sheet is composed");
    await act(async () => { await applySvgReviewPatch({ recs: [{ id: "bread", review: "declined" }] }); });
    await waitUntil(() => text("builder-library-count") === "2", "it is gone");
    await click("builder-template-save");
    await waitUntil(() => calls.some((c) => c.path === "/library/templates/put"), "a template saved after it still goes to the database", 6000);
  });

  // 2026-12-22 (⚙ Databases): what was sent to one database was not sent to the next one
  it("another database that is empty gets the templates too, although the first one has them already", async () => {
    setLibraryMode("database");
    await start();
    await waitUntil(() => q("builder-artboard") !== null, "a sheet is composed");
    await click("builder-template-save");
    const puts = () => calls.filter((c) => c.path === "/library/templates/put" && (c.body.items as unknown[]).length > 0).length;
    await waitUntil(() => puts() === 1, "the first database has the template", 6000);
    await act(async () => { announceLibraryChanged(); }); // the helper now answers from another, empty database
    await waitUntil(() => puts() === 2, "the second one gets it as well", 6000);
  });

  // 2026-12-25: the app's artboards must survive a database that answers or takes only half
  it("when the artboards cannot be listed nothing of the database is shown and the folder's stay kept; when they are refused, the templates are not sent before them", async () => {
    const own = newTemplate(parseSheetConfig(DEFAULT_CONFIG), [], "2026-12-01T00:00:00.000Z", "tpl-own"), art = newArtboard(own, [], { now: "2026-12-01T00:00:00.000Z", id: "art-own", placedIds: ["apple"] });
    const keep = () => { localStorage.setItem(BUILDER_TEMPLATES_KEY, JSON.stringify([own])); localStorage.setItem(BUILDER_ARTBOARDS_KEY, JSON.stringify([art])); };
    const refusing = (route: string) => { helper(); const ok = globalThis.fetch;
      vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => { const out = await ok(url, init); return String(url).endsWith(route) ? new Response(JSON.stringify({ reason: "busy" }), { status: 500 }) : out; })); };
    setLibraryMode("database");
    keep(); dbTemplates = [{ id: own.id, name: own.name, folder: null, json: own }]; refusing("/artboards/list");
    await start();
    await waitUntil(() => /Database not available — busy/.test(text("builder-toast")), "it says why");
    await settle(600);
    expect(calls.some((c) => c.path.endsWith("/put"))).toBe(false); // a half answer never makes the app send, or take out, anything
    expect(localStorage.getItem(BUILDER_ARTBOARDS_KEY)).toContain("art-own");
    act(() => ui.unmount()); host.remove();

    resetLibrarySent(); keep(); dbTemplates = []; refusing("/artboards/put");
    await start();
    await waitUntil(() => calls.some((c) => c.path === "/library/artboards/put"), "the artboards were offered", 6000);
    await settle(200);
    expect(calls.some((c) => c.path === "/library/templates/put")).toBe(false); // with templates and no artboards in it, the next start would take the empty list over
  });

  it.each(["/icons/list", "/templates/list"])("a late database answer (%s) changes nothing once the app is back on Folders", async (route) => {
    const kept = newTemplate(parseSheetConfig(DEFAULT_CONFIG), [], "2026-12-01T00:00:00.000Z", "tpl-db");
    dbTemplates = [{ id: kept.id, name: kept.name, folder: null, json: kept }];
    let answer: () => void = () => undefined;
    const late = new Promise<void>((r) => { answer = r; });
    const quick = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => { if (String(url).endsWith(route)) await late; return quick(url, init); }));
    setLibraryMode("database");
    await start();
    await settle(300);
    await click("library-mode-folder");
    await act(async () => { answer(); });
    await settle(300);
    expect(text("builder-library-count")).toBe("0");
    expect(q("builder-template-tpl-db")).toBeNull();
    expect(localStorage.getItem(BUILDER_TEMPLATES_KEY) ?? "").not.toContain("tpl-db");
  });
});
