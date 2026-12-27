// @vitest-environment happy-dom
// stockupload_scan_snapshot.test.tsx — the Upload tab shows its list at once
// after a reload (2026-12-16, user: "load of 1280 is about 15 s — make it close
// to 1-2 sec"). In the browser every folder / file call costs about a
// millisecond and a scan of 1 280 packages needs thousands of them, so a
// reload cannot be quick by scanning alone. The last scan's result is kept
// (stockupload/scansnapshot.ts, IndexedDB) and shown the moment the remembered
// folder is known; the real scan then runs as before and replaces it.
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { idbPut } from "../src/batch/store";
import type { DirHandleLike } from "../src/lib/fs";
import { clearKnownRoots } from "../src/lib/knownroots";
import { discoverExportedItems } from "../src/lib/stockupload/discovery";
import { newExportRecord, serializeExportRecord } from "../src/lib/upload/export";
import { DEFAULT_UPLOAD_SETTINGS } from "../src/lib/upload/settings";
import { createPackageRoot } from "../src/library/packageroot";
import { HistoryProvider } from "../src/state/HistoryProvider";
import { resetAppStore } from "../src/state/appstore";
import StockUploadPanel from "../src/stockupload/StockUploadPanel";
import { loadScanSnapshot, saveScanSnapshot, SCAN_SNAPSHOT_STORE, snapshotKeyOf } from "../src/stockupload/scansnapshot";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { settle, waitUntil } from "./helpers/quiet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const stored = new Map<string, unknown>();
vi.mock("../src/batch/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/batch/store")>();
  return { ...actual, saveHandles: vi.fn(async (name: string, handles: unknown) => { stored.set(name, handles); }), loadHandles: vi.fn(async (name: string) => stored.get(name) ?? null) };
});

/** `n` committed packages: <root>/pack_k/export/{export.json, icon_k.svg}. */
function workspace(name: string, n: number): FakeDir {
  const root = new FakeDir(name);
  for (let k = 0; k < n; k += 1) {
    const dir = `pack_${k}`, stem = `icon_${k}`, pack = new FakeDir(dir), exp = new FakeDir("export");
    root.children.set(dir, pack);
    pack.children.set("export", exp);
    const rec = newExportRecord({
      pair: { id: `item-${k}`, base: stem, suffix: "", dir },
      source: { svgPath: `${dir}/${stem}_AI.svg`, version: 1, approval: "approved", fingerprint: "10:1" },
      settings: { defaults: DEFAULT_UPLOAD_SETTINGS, overrides: {}, effective: DEFAULT_UPLOAD_SETTINGS, fingerprint: "f" },
      svgo: { enabled: true, version: "3", config: "default", beforeBytes: 10, afterBytes: 10, beforeHash: "0", afterHash: "0" },
      epsEnabled: false, now: "2026-10-27T10:00:00.000Z",
    });
    rec.stage = "committed";
    rec.status = "processed";
    rec.timestamps.committedAt = "2026-10-27T10:01:00.000Z";
    rec.outputs = { svg: { path: `${dir}/export/${stem}.svg`, bytes: 6, hash: "sha256:s" }, jpg: null, eps: null };
    const text = serializeExportRecord(rec);
    exp.children.set("export.json", new FakeFile("export.json", text.length, 2000, text));
    exp.children.set(`${stem}.svg`, new FakeFile(`${stem}.svg`, 6, 2000, "<svg/>"));
  }
  return root;
}

describe("the kept scan", () => {
  it("comes back for the same folder, with every item as it was", async () => {
    const root = workspace("stock_ws", 3);
    const found = await discoverExportedItems(root);
    expect(await saveScanSnapshot(root, found)).toBe(true);
    const back = await loadScanSnapshot(workspace("stock_ws", 0));
    expect(back?.items.map((it) => it.id)).toEqual(["item-0", "item-1", "item-2"]);
    expect(back).toEqual(found);
  });

  it("is not used for another folder, and a damaged one is ignored", async () => {
    const root = workspace("stock_ws", 2);
    await saveScanSnapshot(root, await discoverExportedItems(root));
    expect(await loadScanSnapshot(workspace("another", 0))).toBeNull();
    await idbPut(SCAN_SNAPSHOT_STORE, snapshotKeyOf(root), { v: 1, root: "stock_ws", discovery: { items: [{ id: 5 }] } });
    expect(await loadScanSnapshot(root)).toBeNull();
    await idbPut(SCAN_SNAPSHOT_STORE, snapshotKeyOf(root), "nonsense");
    expect(await loadScanSnapshot(root)).toBeNull();
  });
});

describe("the packages of the database (2026-12-27)", () => {
  const io = { files: async () => null, renderJpeg: async () => null, save: async () => true };
  async function packages(n: number): Promise<DirHandleLike> {
    const found = await discoverExportedItems(workspace("stock_ws", n));
    return createPackageRoot(found.items.map((it) => ({ id: it.id, kind: "icon" as const, exportDir: it.exportDir, stem: it.stem, record: it.record, svgBytes: 6, epsBytes: 0, sheet: null, updatedAt: "2026-12-27T10:00:00.000Z" })), io);
  }

  it("their list is not kept a second time: at the next start the database gives it", async () => {
    stored.clear();
    const root = await packages(2);
    expect(await saveScanSnapshot(root, await discoverExportedItems(root))).toBe(false);
    expect(await loadScanSnapshot(root)).toBeNull();
  });

  it("the page gets its turns while they are listed", async () => {
    const root = await packages(60);
    let clock = 0, turns = 0;
    const later = setTimeout;
    vi.spyOn(performance, "now").mockImplementation(() => (clock += 1));
    vi.stubGlobal("MessageChannel", undefined); // the turn is a timer then (lib/yield.ts)
    vi.stubGlobal("setTimeout", (fn: () => void, ms?: number) => { turns += 1; return later(fn, ms); });
    try {
      const seen: number[] = [], json = JSON.parse;
      vi.spyOn(JSON, "parse").mockImplementation((text, reviver) => { seen.push(turns); return json(text, reviver); });
      expect((await discoverExportedItems(root)).items).toHaveLength(60);
      expect(new Set(seen).size).toBeGreaterThan(3); // the records are not read in one piece
    } finally {
      vi.restoreAllMocks(); vi.unstubAllGlobals();
    }
  });
});

describe("after a reload", () => {
  let host: HTMLDivElement;
  let ui: Root;
  const q = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  beforeEach(() => {
    stored.clear();
    clearKnownRoots();
    resetAppStore();
    localStorage.clear();
    (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = async () => { throw new Error("cancelled"); };
    host = document.createElement("div");
    document.body.append(host);
    ui = createRoot(host);
  });
  afterEach(() => { act(() => ui.unmount()); host.remove(); delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker; });

  it("the rows of the last session are on screen while the folder is still being scanned; the scan then has the last word", async () => {
    const before = workspace("stock_ws", 2);
    await saveScanSnapshot(before, await discoverExportedItems(before));
    // since then one package was added on disk — and this disk answers only when the test lets it
    const now = workspace("stock_ws", 3);
    let open!: () => void;
    const gate = new Promise<void>((done) => { open = done; });
    const entries = now.entries.bind(now);
    now.entries = async function* () { await gate; yield* entries(); } as typeof now.entries;
    stored.set("__stock_upload__", { source: now });

    act(() => { ui.render(<HistoryProvider><StockUploadPanel active /></HistoryProvider>); });
    await waitUntil(() => q("stock-row-item-1") !== null, "the kept rows are shown");
    expect(q("stock-row-item-0")).not.toBeNull();
    expect(q("stock-row-item-2")).toBeNull(); // not known yet
    expect(q("stock-rescan")?.textContent ?? "").toMatch(/Scanning/); // the folder is still being read

    await act(async () => { open(); });
    await waitUntil(() => q("stock-row-item-2") !== null, "the scan brings the new package");
    await settle(0);
    expect((await loadScanSnapshot(now))?.items).toHaveLength(3); // kept for the next reload
  });
});
