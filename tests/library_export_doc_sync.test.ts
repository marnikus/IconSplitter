// @vitest-environment happy-dom
// library_export_doc_sync.test.ts — what follows into the library database by
// itself in Database mode (2026-12-18, docs/current/sor/library-db-packages.md;
// user: "saving in DB after export… upload history and site statuses — yes…
// SVG to upload also saved to DB as it is approved or exported"):
//  - an export: the exported item's package (record, SVG, EPS — no JPG) is
//    saved, found by a scan of ITS export folder only;
//  - the Upload tab's history and per-site statuses: each change is sent, and a
//    browser that has none takes the database's.
// On Folders nothing is sent.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { syncExportsToLibrary } from "../src/library/exportsync";
import { DOC_SYNC_KEY, pullLibraryDocs, pushLibraryDoc, SYNCED_STORES } from "../src/library/docsync";
import { newExportRecord, serializeExportRecord } from "../src/lib/upload/export";
import { DEFAULT_UPLOAD_SETTINGS } from "../src/lib/upload/settings";
import { setLibraryMode } from "../src/state/librarymode";
import { appendStockUploadBatch, getStockUploadBatches, resetStockUploadBatches, STOCK_UPLOAD_BATCH_HISTORY_KEY } from "../src/stockupload/batchhistorystore";
import { STOCK_FACTORIES_KEY } from "../src/stockupload/factorystore";
import { getStockHistory, recordSiteUploadStatus, resetStockHistory, STOCK_HISTORY_KEY } from "../src/stockupload/historystore";
import { FakeDir, FakeFile } from "./helpers/fakefs";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';
const EPS = "%!PS-Adobe-3.0 EPSF-3.0\n";

function workspace(): { root: FakeDir; listed: string[] } {
  const listed: string[] = [];
  const dir = (name: string): FakeDir => {
    const d = new FakeDir(name);
    const entries = d.entries.bind(d);
    d.entries = async function* () { listed.push(name); yield* entries(); } as typeof d.entries;
    return d;
  };
  const root = dir("stock_ws");
  for (const k of [0, 1, 2]) {
    const name = `pack_${k}`, stem = `icon_${k}`, pack = dir(name), exp = dir(`export`);
    root.children.set(name, pack);
    pack.children.set("export", exp);
    const rec = newExportRecord({
      pair: { id: `item-${k}`, base: stem, suffix: "", dir: name },
      source: { svgPath: `${name}/${stem}_AI.svg`, version: 1, approval: "approved", fingerprint: "10:1" },
      settings: { defaults: DEFAULT_UPLOAD_SETTINGS, overrides: {}, effective: DEFAULT_UPLOAD_SETTINGS, fingerprint: "f" },
      svgo: { enabled: true, version: "3", config: "default", beforeBytes: 10, afterBytes: 10, beforeHash: "0", afterHash: "0" },
      epsEnabled: true, now: "2026-10-27T10:00:00.000Z",
    });
    rec.stage = "committed";
    rec.status = "processed";
    rec.timestamps.committedAt = "2026-10-27T10:01:00.000Z";
    rec.outputs = {
      svg: { path: `${name}/export/${stem}.svg`, bytes: SVG.length, hash: "s" }, jpg: { path: `${name}/export/${stem}.jpg`, bytes: 9, hash: "j" },
      eps: { path: `${name}/export/${stem}.eps`, bytes: EPS.length, hash: "e" },
    };
    const text = serializeExportRecord(rec);
    exp.children.set("export.json", new FakeFile("export.json", text.length, 2000, text));
    exp.children.set(`${stem}.svg`, new FakeFile(`${stem}.svg`, SVG.length, 2000, SVG));
    exp.children.set(`${stem}.eps`, new FakeFile(`${stem}.eps`, EPS.length, 2000, EPS));
    exp.children.set(`${stem}.jpg`, new FakeFile(`${stem}.jpg`, 9, 2000, "jpeg-data"));
  }
  return { root, listed };
}

type Call = { path: string; body: Record<string, unknown> };
let calls: Call[] = [];
let dbDocs: Record<string, string> = {};
beforeEach(() => {
  localStorage.clear();
  resetStockUploadBatches();
  resetStockHistory();
  calls = [];
  dbDocs = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const at = new URL(url).pathname;
    const body = init?.body === undefined ? {} : JSON.parse(String(init.body)) as Record<string, unknown>;
    calls.push({ path: at, body });
    if (at === "/library/documents/get") return new Response(JSON.stringify({ ok: true, documents: dbDocs }), { status: 200 });
    if (at === "/library/documents/put") for (const d of body.items as Array<{ key: string; text: string }>) dbDocs[d.key] = d.text;
    return new Response(JSON.stringify({ ok: true, saved: 1 }), { status: 200 });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("an export followed into the database", () => {
  it("saves the exported item's package — record, SVG, EPS, no JPG — reading only its own export folder", async () => {
    setLibraryMode("database");
    const ws = workspace();
    const out = await syncExportsToLibrary(ws.root, ["pack_1/export", "pack_1/export"]);
    expect(out).toEqual({ saved: 1, skipped: 0, failed: null });
    const sent = calls.filter((c) => c.path === "/library/packages/put").flatMap((c) => c.body.items as Array<Record<string, unknown>>);
    expect(sent.map((p) => [p.id, p.exportDir, p.svg, atob(p.epsBase64 as string)])).toEqual([["item-1", "pack_1/export", SVG, EPS]]);
    expect(JSON.stringify(sent)).not.toContain("jpeg-data");
    expect(ws.listed).not.toContain("pack_0");
    expect(ws.listed).not.toContain("pack_2");
  });

  it("sends nothing on Folders, and nothing for a folder with no committed export", async () => {
    const ws = workspace();
    expect(await syncExportsToLibrary(ws.root, ["pack_1/export"])).toEqual({ saved: 0, skipped: 0, failed: null });
    setLibraryMode("database");
    expect(await syncExportsToLibrary(ws.root, ["nowhere/export"])).toEqual({ saved: 0, skipped: 0, failed: null });
    expect(calls.filter((c) => c.path === "/library/packages/put")).toEqual([]);
  });
});

describe("the upload history and site statuses", () => {
  const batch = (id: string) => ({ id, stockId: "adobe", stockName: "Adobe Stock", uploadedAt: "2026-12-18T10:00:00.000Z", uploadedCount: 1, failedCount: 0, cancelled: false, rootPath: "F:\\x",
    files: [{ itemId: "item-1", fileName: "a.eps", format: "eps" as const, relPath: "p/export/a.eps", fullPath: "F:\\x\\p\\export\\a.eps" }] });

  it("names the stores it keeps in step — the upload factories on Folders too (2026-12-22)", () => {
    expect(SYNCED_STORES.map((s) => s.key).sort()).toEqual([STOCK_UPLOAD_BATCH_HISTORY_KEY, STOCK_HISTORY_KEY, STOCK_FACTORIES_KEY].sort());
    expect(SYNCED_STORES.filter((s) => s.always === true).map((s) => s.key)).toEqual([STOCK_FACTORIES_KEY]);
  });

  it("a change is sent whole under the store's key (Database mode only)", async () => {
    appendStockUploadBatch(batch("run-1"));
    expect(await pushLibraryDoc(STOCK_UPLOAD_BATCH_HISTORY_KEY)).toBe(false); // on Folders
    setLibraryMode("database");
    expect(await pushLibraryDoc(STOCK_UPLOAD_BATCH_HISTORY_KEY)).toBe(true);
    expect(JSON.parse(dbDocs[STOCK_UPLOAD_BATCH_HISTORY_KEY]).batches.map((b: { id: string }) => b.id)).toEqual(["run-1"]);
    const n = calls.length;
    expect(await pushLibraryDoc(STOCK_UPLOAD_BATCH_HISTORY_KEY)).toBe(false); // nothing changed since: not sent again
    expect(calls).toHaveLength(n);
  });

  it("a browser with no history of its own takes the database's", async () => {
    setLibraryMode("database");
    dbDocs[STOCK_UPLOAD_BATCH_HISTORY_KEY] = JSON.stringify({ v: 1, batches: [batch("from-db")] });
    dbDocs[STOCK_HISTORY_KEY] = JSON.stringify({ v: 1, history: { "item-1": { adobe: { status: "uploaded", formats: ["eps"], uploadedAt: "2026-12-18T10:00:00.000Z", error: null } } } });
    await pullLibraryDocs();
    expect(getStockUploadBatches().map((b) => b.id)).toEqual(["from-db"]);
    expect(Object.keys(getStockHistory())).toEqual(["item-1"]);
  });

  it("history made here since the last send is never thrown away: it is sent up instead", async () => {
    setLibraryMode("database");
    appendStockUploadBatch(batch("local-new")); // never sent
    recordSiteUploadStatus("item-9", "adobe", { status: "uploaded", formats: ["eps"], uploadedAt: "2026-12-18T11:00:00.000Z", error: null });
    dbDocs[STOCK_UPLOAD_BATCH_HISTORY_KEY] = JSON.stringify({ v: 1, batches: [batch("older-in-db")] });
    await pullLibraryDocs();
    expect(getStockUploadBatches().map((b) => b.id)).toEqual(["local-new"]);
    expect(JSON.parse(dbDocs[STOCK_UPLOAD_BATCH_HISTORY_KEY]).batches.map((b: { id: string }) => b.id)).toEqual(["local-new"]);
    expect(JSON.parse(dbDocs[STOCK_HISTORY_KEY]).history["item-9"]).toBeTruthy();
    expect(localStorage.getItem(DOC_SYNC_KEY)).not.toBeNull();
  });

  it("after a send, a later change in the database (another browser) is taken", async () => {
    setLibraryMode("database");
    appendStockUploadBatch(batch("run-1"));
    await pushLibraryDoc(STOCK_UPLOAD_BATCH_HISTORY_KEY);
    dbDocs[STOCK_UPLOAD_BATCH_HISTORY_KEY] = JSON.stringify({ v: 1, batches: [batch("run-1"), batch("run-2")] });
    await pullLibraryDocs();
    expect(getStockUploadBatches().map((b) => b.id)).toEqual(["run-1", "run-2"]);
  });
});
