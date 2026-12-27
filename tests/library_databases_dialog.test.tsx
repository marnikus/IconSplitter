// @vitest-environment happy-dom
// library_databases_dialog.test.tsx — ⚙ Databases (2026-12-22, ui/LibraryDatabasesDialog.tsx + library/switchdb.ts;
// docs/current/sor/library-db-manage.md). User: "add path for database so user can link it, also say where to find it,
// and how build new one and manage others". And what a switch must never lose: upload history and site statuses.
import { readFileSync } from "node:fs";
import path from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pullLibraryDocs, pushLibraryDoc } from "../src/library/docsync";
import { onLibraryChanged } from "../src/library/approvalsync";
import { beforeDatabaseSwitch } from "../src/library/switchdb";
import { markRunning } from "../src/lib/runbusy";
import { libraryMode, setLibraryMode } from "../src/state/librarymode";
import { appendStockUploadBatch, getStockUploadBatches, resetStockUploadBatches, STOCK_UPLOAD_BATCH_HISTORY_KEY } from "../src/stockupload/batchhistorystore";
import { getStockHistory, recordSiteUploadStatus, resetStockHistory, STOCK_HISTORY_KEY } from "../src/stockupload/historystore";
import LibraryModeSwitch from "../src/ui/LibraryModeSwitch";
import { settle, waitUntil } from "./helpers/quiet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const HOME = "C:\\Users\\me\\IconSplitter";
const A = `${HOME}\\library.sqlite`, B = "D:\\icons\\old.sqlite";
type Db = { icons: number; docs: Record<string, string> };
type Call = { path: string; body: Record<string, unknown> };
let calls: Call[] = [];
let dbs: Record<string, Db> = {};
let current = A;
let down = false;

const listed = () => ({ ok: true, current, folder: HOME, pinned: false, databases: Object.entries(dbs).map(([path, d]) => ({
  path, name: path.split("\\").pop()!.replace(".sqlite", ""), current: path === current, exists: true, bytes: 2_500_000, modifiedAt: "2026-12-20T10:00:00.000Z",
  counts: { icons: d.icons, templates: 0, artboards: 0, usage: 0, packages: 0 }, reason: null })) });
const ROUTES: Record<string, (b: Record<string, unknown>) => unknown> = {
  "/library/status": () => ({ ok: true, available: true, path: current, schema: 4, counts: { icons: dbs[current].icons, templates: 0, artboards: 0, usage: 0, packages: 0 } }),
  "/library/databases": listed,
  "/library/databases/use": (b) => { if (dbs[String(b.path)] === undefined) return { reason: `no file at ${String(b.path)}` }; current = String(b.path); return listed(); },
  "/library/databases/create": (b) => { current = `${HOME}\\${String(b.path)}.sqlite`; dbs[current] = { icons: 0, docs: {} }; return listed(); },
  "/library/databases/forget": (b) => { delete dbs[String(b.path)]; return listed(); },
  "/library/databases/backup": () => ({ ok: true, file: `${HOME}\\backups\\library 2026-12-22 170000.sqlite` }),
  "/library/documents/get": () => ({ ok: true, documents: { ...dbs[current].docs }, path: current }),
  "/library/documents/put": (b) => { for (const d of b.items as Array<{ key: string; text: string }>) dbs[current].docs[d.key] = d.text; return { ok: true, saved: 1, path: current }; },
  "/open-folder": () => ({ ok: true }),
};

let host: HTMLDivElement, ui: Root;
const q = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => q(id)?.textContent ?? "";
const click = async (id: string) => {
  await waitUntil(() => q(id) !== null, `element ${id}`);
  await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await settle(20);
};
const type = async (id: string, value: string) => {
  const el = q(id) as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const open = async () => { await act(async () => { ui.render(<LibraryModeSwitch />); }); await click("library-databases-open"); await waitUntil(() => q("library-db-current") !== null || q("library-db-note") !== null, "the window is filled"); };
it("lies over a tab's own sticky header (layer 30), which covered its Close button (2026-12-24)", async () => {
  await open();
  expect(q("library-databases")!.className).toContain("library-layer");
  const css = readFileSync(path.resolve(__dirname, "../src/index.css"), "utf8");
  expect(Number(/\.svg-backdrop\.library-layer \{ z-index: (\d+)/.exec(css)?.[1])).toBeGreaterThan(30);
});
const batch = (id: string, at = "2026-12-18T10:00:00.000Z") => ({ id, stockId: "adobe", stockName: "Adobe Stock", uploadedAt: at, uploadedCount: 1, failedCount: 0, cancelled: false, rootPath: "F:\\x",
  files: [{ itemId: "item-1", fileName: "a.eps", format: "eps" as const, relPath: "p/export/a.eps", fullPath: "F:\\x\\p\\export\\a.eps" }] });
const site = (uploadedAt: string, status: "uploaded" | "failed" = "uploaded") => ({ status, formats: ["eps" as const], uploadedAt, error: null });

beforeEach(() => {
  localStorage.clear();
  resetStockUploadBatches();
  resetStockHistory();
  calls = [];
  down = false;
  current = A;
  dbs = { [A]: { icons: 0, docs: {} }, [B]: { icons: 1280, docs: {} } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (down) throw new TypeError("Failed to fetch");
    const at = new URL(url).pathname, body = init?.body === undefined ? {} : JSON.parse(String(init.body)) as Record<string, unknown>;
    calls.push({ path: at, body });
    const out = ROUTES[at]?.(body) as { ok?: boolean } | undefined;
    return new Response(JSON.stringify(out ?? { reason: "not found" }), { status: out === undefined ? 404 : out.ok ? 200 : 400 });
  }));
  host = document.createElement("div");
  document.body.append(host);
  ui = createRoot(host);
});
afterEach(() => { act(() => ui.unmount()); host.remove(); markRunning("test-run", false); vi.unstubAllGlobals(); });

describe("⚙ Databases", () => {
  it("is there on Folders too: it says where the database is, that it is empty, and how to fill it", async () => {
    await open();
    expect(libraryMode()).toBe("folder");
    expect(text("library-db-current")).toContain(A);
    expect(text("library-db-current")).toMatch(/empty/i);
    expect(text("library-db-help")).toMatch(/Import templates and artboards to database/);
    expect(text("library-db-help")).toMatch(/It saves no icons/);
    expect(text("library-db-help")).toMatch(/Import packages to database/);
    await click("library-db-show");
    expect(calls.find((c) => c.path === "/open-folder")!.body).toEqual({ path: HOME, select: A });
  });

  it("lists the other databases with what they hold; Use works from it and the tabs are told; the mode stays", async () => {
    let told = 0;
    const off = onLibraryChanged(() => { told += 1; });
    await open();
    expect(text("library-db-row-1")).toMatch(/1280 icons/);
    await click("library-db-use-1");
    expect(current).toBe(B);
    expect(text("library-db-current")).toContain(B);
    expect(text("library-db-note")).toMatch(/old/);
    expect(told).toBe(1);
    expect(libraryMode()).toBe("folder");
    off();
  });

  it("links a pasted path and makes a new one by name; a refusal is said and changes nothing", async () => {
    await open();
    await type("library-db-link-path", "D:\\nope.sqlite");
    await click("library-db-link");
    expect(text("library-db-note")).toMatch(/no file at D:\\nope\.sqlite/);
    expect(current).toBe(A);
    await type("library-db-link-path", B);
    await click("library-db-link");
    expect(current).toBe(B);
    await type("library-db-new-name", "Christmas");
    await click("library-db-create");
    expect(text("library-db-current")).toContain(`${HOME}\\Christmas.sqlite`);
  });

  it("takes one off the list, makes a back-up and says where it is", async () => {
    await open();
    await click("library-db-forget-1");
    expect(q("library-db-row-1")).toBeNull();
    expect(text("library-db-note")).toMatch(/file .*stays|not deleted/i);
    await click("library-db-backup");
    expect(text("library-db-note")).toContain("backups\\library 2026-12-22");
  });

  it("the switch's own note follows the database now in use", async () => {
    setLibraryMode("database");
    await open();
    await click("library-db-use-1");
    await waitUntil(() => /1280 icons/.test(text("library-mode-note")), "the note counts the new database");
  });

  it("a helper that is not running is said with what to start", async () => {
    down = true;
    await open();
    expect(text("library-db-note")).toMatch(/helper is not running/);
  });
});

describe("a switch loses nothing", () => {
  it("waits for a running upload or import, and for changes the current database refuses", async () => {
    markRunning("test-run", true);
    await open();
    await click("library-db-use-1");
    expect(current).toBe(A);
    expect(text("library-db-note")).toMatch(/running/);
    markRunning("test-run", false);
    setLibraryMode("database");
    const off = beforeDatabaseSwitch(async () => false);
    await click("library-db-use-1");
    expect(current).toBe(A);
    expect(text("library-db-note")).toMatch(/not (yet )?saved/);
    off();
    await click("library-db-use-1");
    expect(current).toBe(B);
  });

  it("a new empty database gets this browser's upload history, although it was sent to the old one already", async () => {
    setLibraryMode("database");
    appendStockUploadBatch(batch("run-1"));
    await pullLibraryDocs();
    expect(dbs[A].docs[STOCK_UPLOAD_BATCH_HISTORY_KEY]).toContain("run-1");
    await open();
    await type("library-db-new-name", "fresh");
    await click("library-db-create");
    await waitUntil(() => (dbs[current].docs[STOCK_UPLOAD_BATCH_HISTORY_KEY] ?? "").includes("run-1"), "the history came along");
  });

  it("an older database's history is joined with this browser's: every upload stays known, the later status wins", async () => {
    dbs[B].docs[STOCK_UPLOAD_BATCH_HISTORY_KEY] = JSON.stringify({ v: 1, batches: [batch("old-run", "2026-10-01T10:00:00.000Z")] });
    dbs[B].docs[STOCK_HISTORY_KEY] = JSON.stringify({ v: 1, history: {
      "item-old": { adobe: site("2026-10-01T10:00:00.000Z") }, "item-1": { adobe: site("2026-10-01T10:00:00.000Z", "failed"), getty: site("2026-10-02T10:00:00.000Z") } } });
    setLibraryMode("database");
    appendStockUploadBatch(batch("run-1"));
    recordSiteUploadStatus("item-1", "adobe", site("2026-12-18T10:00:00.000Z"));
    await pullLibraryDocs();
    const inA = dbs[A].docs[STOCK_HISTORY_KEY];
    await open();
    await click("library-db-use-1");
    await waitUntil(() => getStockUploadBatches().length === 2, "both histories are known");
    expect(getStockUploadBatches().map((b) => b.id)).toEqual(["old-run", "run-1"]);
    expect(getStockHistory()["item-1"]).toMatchObject({ adobe: { status: "uploaded" }, getty: { status: "uploaded" } });
    expect(getStockHistory()["item-old"]).toBeTruthy();
    expect(JSON.parse(dbs[B].docs[STOCK_UPLOAD_BATCH_HISTORY_KEY]).batches).toHaveLength(2);
    expect(dbs[A].docs[STOCK_HISTORY_KEY]).toBe(inA); // the database left behind is as it was
    expect(await pushLibraryDoc(STOCK_HISTORY_KEY)).toBe(false); // …and nothing is left to send
  });
});
