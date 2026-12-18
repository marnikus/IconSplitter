// @vitest-environment happy-dom
// svg_builder_database_undo.test.tsx — the app's Undo / Redo in Database mode
// (2026-12-18, user: "history should work smooth with SQLite, able to undo any
// operation that was written"; docs/current/sor/library-db.md "History").
// The one undo timeline restores the app's lists, and the database is sent the
// restored state — so what Undo shows is what the database holds. It must work
// with NO folder open, also for an artboard that once had a folder on disk
// (imported): in Database mode the lists change without moving folders.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { resetAppStore } from "../src/state/appstore";
import { setLibraryMode } from "../src/state/librarymode";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newArtboard } from "../src/lib/svgBuilder/artboards";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import { resetLibrarySent } from "../src/svgBuilder/actions/librarysource";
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

const tpl = newTemplate(parseSheetConfig(DEFAULT_CONFIG), [], "2026-12-01T00:00:00.000Z", "tpl-db");
/** An artboard that was imported from a folder: it still names its folder on disk. */
const imported = { ...newArtboard(tpl, [], { now: "2026-12-01T00:00:00.000Z", id: "art-old", placedIds: ["apple"] }), name: "Imported sheet", folder: "_artboard_sheets/plain/artboard_01" };

type Put = { items: Array<{ id: string }>; remove: string[] };
let puts: Put[] = [];
let dbArtboards: unknown[] = [];
function helper(): void {
  puts = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const at = new URL(url).pathname;
    if (!at.startsWith("/library/")) return new Response(JSON.stringify({ data: [] }), { status: 200 });
    const body = init?.body === undefined ? {} : JSON.parse(String(init.body)) as Record<string, unknown>;
    if (at === "/library/artboards/put") puts.push(body as unknown as Put);
    const answers: Record<string, unknown> = {
      "/library/status": { ok: true, available: true, path: "x.sqlite", schema: 2, counts: { icons: 3, templates: 1, artboards: dbArtboards.length, usage: 0 } },
      "/library/icons/list": { ok: true, icons: IDS.map(rowOf) },
      "/library/icons/indexes": { ok: true, indexes: {} },
      "/library/icons/svg": { ok: true, svgs: Object.fromEntries(((body.ids as string[] | undefined) ?? []).map((id) => [id, SVG])) },
      "/library/templates/list": { ok: true, templates: [{ id: tpl.id, name: tpl.name, folder: null, json: tpl }] },
      "/library/artboards/list": { ok: true, artboards: dbArtboards },
      "/library/templates/put": { ok: true, saved: 0 },
      "/library/artboards/put": { ok: true, saved: 0 },
    };
    return new Response(JSON.stringify(answers[at] ?? { reason: "not found" }), { status: answers[at] === undefined ? 404 : 200 });
  }));
}

let host: HTMLDivElement;
let ui: Root;
const q = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => q(id)?.textContent ?? "";
const rows = () => [...host.querySelectorAll('[data-testid^="builder-artboard-check-"]')].map((el) => (el as HTMLElement).dataset.testid!.replace("builder-artboard-check-", ""));
const click = async (id: string) => {
  await waitUntil(() => q(id) !== null, `element ${id}`);
  await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await settle(0);
};
/** The last thing the database was told about an artboard id: "kept" (sent) or "removed". */
const lastWord = (id: string): string | null => {
  for (const p of [...puts].reverse()) {
    if (p.remove.includes(id)) return "removed";
    if (p.items.some((a) => a.id === id)) return "kept";
  }
  return null;
};

async function start(): Promise<void> {
  setLibraryMode("database");
  (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = async () => { throw new Error("no folder is opened in this test"); };
  host = document.createElement("div");
  document.body.appendChild(host);
  ui = createRoot(host);
  act(() => { ui.render(<Workbench />); });
  await click("tab-svg-builder");
  await waitUntil(() => q(`builder-template-${tpl.id}`) !== null, "the database's template is listed");
  await click(`builder-template-check-${tpl.id}`);
}

beforeEach(() => { localStorage.clear(); resetAppStore(); resetLibrarySent(); dbArtboards = []; helper(); });
afterEach(() => {
  act(() => ui.unmount());
  host.remove();
  delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  vi.unstubAllGlobals();
});

describe("Undo / Redo reach the database", () => {
  it("a new artboard, its removal, Undo and Redo are each sent — with no folder open", async () => {
    await start();
    await click(`builder-template-add-artboard-${tpl.id}`);
    await waitUntil(() => rows().length === 1, "the artboard is listed");
    const [id] = rows();
    await waitUntil(() => lastWord(id) === "kept", "the new artboard was sent", 6000);
    await click(`builder-artboard-remove-${id}`);
    await waitUntil(() => rows().length === 0, "the artboard is gone from the list");
    await waitUntil(() => lastWord(id) === "removed", "the removal was sent", 6000);
    await click("builder-undo");
    await waitUntil(() => rows().length === 1, "Undo brings it back");
    await waitUntil(() => lastWord(id) === "kept", "the database gets it back", 6000);
    await click("builder-redo");
    await waitUntil(() => rows().length === 0, "Redo removes it again");
    await waitUntil(() => lastWord(id) === "removed", "the database follows", 6000);
  });

  it("an imported artboard that names a folder on disk is removed and restored without that folder", async () => {
    dbArtboards = [{ id: imported.id, templateId: tpl.id, name: imported.name, folder: imported.folder, exportedAt: null, uploadName: null, json: imported }];
    await start();
    await waitUntil(() => rows().includes("art-old"), "the imported artboard is listed");
    await click("builder-artboard-remove-art-old");
    await waitUntil(() => !rows().includes("art-old"), "it is removed");
    expect(text("builder-toast")).not.toMatch(/Open the folder/);
    await waitUntil(() => lastWord("art-old") === "removed", "the removal was sent", 6000);
    await click("builder-undo");
    await waitUntil(() => rows().includes("art-old"), "Undo brings it back");
    await waitUntil(() => lastWord("art-old") === "kept", "the database gets it back", 6000);
  });
});
