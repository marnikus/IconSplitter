// @vitest-environment happy-dom
// stockupload_factory_store.test.ts — where upload factories are kept (2026-12-22, user: "save it in database and
// memory"): in this browser, and in the library database ALSO while the app works on Folders. The upload history is
// mirrored only in Database mode (library_export_doc_sync.test.ts); a factory is something the user wrote, so it is
// joined with the database's copy instead of one side winning, and one that was removed does not come back.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pullLibraryDocs, syncLibraryStore } from "../src/library/docsync";
import { applyEntry } from "../src/state/apply";
import type { HistoryActions, NewEntry } from "../src/state/HistoryProvider";
import { setLibraryMode } from "../src/state/librarymode";
import { appendStockUploadBatch, resetStockUploadBatches } from "../src/stockupload/batchhistorystore";
import { removeUploadFactory, saveUploadFactory } from "../src/stockupload/factoryactions";
import { newFactory, parseFactories, withFactory, EMPTY_FACTORIES, type UploadFactory } from "../src/stockupload/factorymodel";
import { getStockFactories, loadStockFactories, resetStockFactories, STOCK_FACTORIES_KEY, subscribeStockFactories } from "../src/stockupload/factorystore";

const named = (name: string, over: Partial<UploadFactory> = {}): UploadFactory => ({ ...newFactory("adobe-stock"), name, ...over });
const names = () => getStockFactories().factories.map((f) => f.name);
const inDatabase = () => parseFactories(docs[STOCK_FACTORIES_KEY] ?? null).factories.map((f) => f.name);

let docs: Record<string, string> = {};
let calls: string[] = [];
let answer: "ok" | "down" | "none" = "ok";
let database = "C:\\db\\one.sqlite";
let entries: NewEntry[] = [];
const hist = { push: (e: NewEntry) => { entries.push(e); }, pushGesture: vi.fn(), undo: vi.fn(), redo: vi.fn() } as unknown as HistoryActions;

beforeEach(() => {
  localStorage.clear();
  resetStockFactories();
  resetStockUploadBatches();
  docs = {}; calls = []; entries = []; answer = "ok"; database = "C:\\db\\one.sqlite";
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const at = new URL(url).pathname;
    calls.push(at);
    if (answer === "down") throw new TypeError("Failed to fetch");
    if (answer === "none") return new Response(JSON.stringify({ ok: false, reason: "no library database here" }), { status: 503 });
    const body = JSON.parse(String(init?.body ?? "{}")) as { keys?: string[]; items?: Array<{ key: string; text: string }> };
    if (at === "/library/documents/put") for (const d of body.items ?? []) docs[d.key] = d.text;
    const documents = Object.fromEntries((body.keys ?? []).filter((k) => docs[k] !== undefined).map((k) => [k, docs[k]]));
    return new Response(JSON.stringify({ ok: true, saved: 1, documents, path: database }), { status: 200 });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("in this browser", () => {
  it("a saved factory is there after a reload, with the time it was saved", () => {
    const told = vi.fn();
    const off = subscribeStockFactories(told);
    saveUploadFactory(named("  Daily "), hist);
    off();
    expect(told).toHaveBeenCalled();
    resetStockFactories(false); // a reload: the memory is gone, the storage is not
    expect(names()).toEqual([]);
    loadStockFactories();
    expect(names()).toEqual(["Daily"]);
    expect(Date.parse(getStockFactories().factories[0].updatedAt)).toBeGreaterThan(0);
  });

  it("does not overwrite what another open tab of the app saved meanwhile", () => {
    saveUploadFactory(named("Mine"), hist);
    const other = withFactory(parseFactories(localStorage.getItem(STOCK_FACTORIES_KEY)), named("From the other tab", { updatedAt: "2026-12-22T10:00:00.000Z" }));
    localStorage.setItem(STOCK_FACTORIES_KEY, JSON.stringify(other));
    saveUploadFactory(named("Mine too"), hist);
    expect(names()).toEqual(["Mine", "From the other tab", "Mine too"]);
  });

  it("says when the browser could not store it", () => {
    const set = vi.spyOn(localStorage, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    expect(saveUploadFactory(named("Daily"), hist)).toMatch(/full/);
    set.mockRestore();
    expect(saveUploadFactory(named("Daily"), hist)).toBeNull();
  });

  it("saving and removing are single undo steps", async () => {
    const f = named("Daily");
    saveUploadFactory(f, hist);
    saveUploadFactory({ ...f, name: "Weekly" }, hist);
    removeUploadFactory(getStockFactories().factories[0], hist);
    expect(entries.map((e) => e.label)).toEqual(["Save upload factory “Daily”", "Save upload factory “Weekly”", "Remove upload factory “Weekly”"]);
    expect(names()).toEqual([]);
    const undo = async (n: number) => applyEntry({ ...entries[n], id: "h", at: "", v: 2 }, entries[n].before);
    expect(await undo(2)).toBe(true);
    expect(names()).toEqual(["Weekly"]);
    expect(await undo(1)).toBe(true);
    expect(names()).toEqual(["Daily"]);
    expect(await undo(0)).toBe(true);
    expect(names()).toEqual([]);
    expect(await applyEntry({ ...entries[0], id: "h", at: "", v: 2 }, entries[0].after)).toBe(true); // redo
    expect(names()).toEqual(["Daily"]);
    expect(await applyEntry({ ...entries[0], id: "h", at: "", v: 2 }, { id: "x", factory: "junk" })).toBe(false);
  });
});

describe("in the library database", () => {
  it("is saved there while the app works on Folders too — the upload history still is not", async () => {
    setLibraryMode("folder");
    saveUploadFactory(named("Daily"), hist);
    appendStockUploadBatch({ id: "run-1", stockId: "adobe-stock", stockName: "Adobe Stock", uploadedAt: "2026-12-22T10:00:00.000Z", uploadedCount: 0, failedCount: 1, cancelled: false, rootPath: "", files: [] });
    expect(await syncLibraryStore(STOCK_FACTORIES_KEY)).toEqual({ ok: true, value: { path: database } });
    await pullLibraryDocs();
    expect(inDatabase()).toEqual(["Daily"]);
    expect(Object.keys(docs)).toEqual([STOCK_FACTORIES_KEY]);
  });

  it("says why it is not there", async () => {
    saveUploadFactory(named("Daily"), hist);
    answer = "down";
    expect(await syncLibraryStore(STOCK_FACTORIES_KEY)).toMatchObject({ ok: false, reason: expect.stringMatching(/helper is not running/) });
    answer = "none";
    expect(await syncLibraryStore(STOCK_FACTORIES_KEY)).toMatchObject({ ok: false, reason: "no library database here" });
    expect(names()).toEqual(["Daily"]);
  });

  it("a new browser takes them", async () => {
    docs[STOCK_FACTORIES_KEY] = JSON.stringify(withFactory(EMPTY_FACTORIES, named("From the database", { updatedAt: "2026-12-22T09:00:00.000Z" })));
    await syncLibraryStore(STOCK_FACTORIES_KEY);
    expect(names()).toEqual(["From the database"]);
  });

  it("factories saved here and elsewhere since the last time are all kept", async () => {
    saveUploadFactory(named("First"), hist);
    await syncLibraryStore(STOCK_FACTORIES_KEY);
    docs[STOCK_FACTORIES_KEY] = JSON.stringify(withFactory(parseFactories(docs[STOCK_FACTORIES_KEY]), named("Elsewhere", { updatedAt: "2026-12-22T09:00:00.000Z" })));
    saveUploadFactory(named("Here"), hist);
    await syncLibraryStore(STOCK_FACTORIES_KEY);
    expect(names().sort()).toEqual(["Elsewhere", "First", "Here"]);
    expect(inDatabase().sort()).toEqual(["Elsewhere", "First", "Here"]);
  });

  it("removing the last one is known there, and it does not come back", async () => {
    saveUploadFactory(named("Daily"), hist);
    await syncLibraryStore(STOCK_FACTORIES_KEY);
    removeUploadFactory(getStockFactories().factories[0], hist);
    await syncLibraryStore(STOCK_FACTORIES_KEY);
    await syncLibraryStore(STOCK_FACTORIES_KEY);
    expect([names(), inDatabase()]).toEqual([[], []]);
    expect(Object.keys(parseFactories(docs[STOCK_FACTORIES_KEY]).removed)).toHaveLength(1);
  });

  it("an older version put back in the database's history window is taken, not overwritten", async () => {
    const f = named("Daily");
    saveUploadFactory(f, hist);
    await syncLibraryStore(STOCK_FACTORIES_KEY);
    const before = docs[STOCK_FACTORIES_KEY];
    saveUploadFactory({ ...f, name: "Weekly" }, hist);
    await syncLibraryStore(STOCK_FACTORIES_KEY);
    docs[STOCK_FACTORIES_KEY] = before; // ↩ Revert
    await pullLibraryDocs();
    expect([names(), inDatabase()]).toEqual([["Daily"], ["Daily"]]);
  });

  it("another database joins: both keep every factory", async () => {
    saveUploadFactory(named("Mine"), hist);
    await syncLibraryStore(STOCK_FACTORIES_KEY);
    database = "C:\\db\\two.sqlite";
    docs = { [STOCK_FACTORIES_KEY]: JSON.stringify(withFactory(EMPTY_FACTORIES, named("Theirs", { updatedAt: "2026-12-22T09:00:00.000Z" }))) };
    await pullLibraryDocs();
    expect(names().sort()).toEqual(["Mine", "Theirs"]);
    expect(inDatabase().sort()).toEqual(["Mine", "Theirs"]);
  });
});
