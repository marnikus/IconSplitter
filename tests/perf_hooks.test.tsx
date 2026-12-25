// perf_hooks.test.tsx — where the performance numbers come from in the app (2026-12-25, src/perf/; docs/current/sor/performance.md):
// the browser's own measures, the progress bars, and the three jobs whose time for 100 icons is kept.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchPage } from "../src/perf/pagewatch";
import { pageWork } from "../src/perf/pagework";
import { saveMetaAt } from "../src/selection/pairstore";
import { setAppState } from "../src/state/appstore";
import { decideReview } from "../src/svg/reviewact";
import { toRow } from "../src/svg/rowmodel";
import { scanSources } from "../src/svg/scan";
import { SCAN_IDLE } from "../src/lib/scanseq";
import type { SvgRow } from "../src/svg/types";
import ProgressFrame from "../src/ui/ProgressFrame";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { dropDb } from "./helpers/idb";
import { pairMetaFor, svgPathFor, svgSource, svgVersion } from "./helpers/svgpair";

type Watcher = { type: string; options: Record<string, unknown>; send: (entries: Array<{ name: string; duration: number }>) => void };
let watchers: Watcher[] = [];
beforeEach(async () => { await dropDb(); setAppState({}); pageWork.take(); pageWork.clear(); watchers = []; });
afterEach(() => { vi.unstubAllGlobals(); });

const NONE = { turned: () => undefined, left: () => undefined, back: () => undefined };
describe("the browser's own measures", () => {
  function stub() {
    vi.stubGlobal("PerformanceObserver", class {
      private readonly take: (list: { getEntries: () => unknown[] }) => void;
      constructor(take: (list: { getEntries: () => unknown[] }) => void) { this.take = take; }
      observe(options: Record<string, unknown>) { watchers.push({ type: String(options.type), options, send: (entries) => this.take({ getEntries: () => entries }) }); }
      disconnect() { watchers = []; }
    });
  }
  it("a freeze is a task over 50 ms; an answer is a click or a key, not the mouse passing by", () => {
    stub(); const end = watchPage(NONE);
    expect(watchers.map((w) => w.options)).toEqual([{ type: "longtask" }, { type: "event", durationThreshold: 16 }]);
    watchers[0].send([{ name: "self", duration: 120 }, { name: "self", duration: 60 }]);
    watchers[1].send([{ name: "pointerover", duration: 400 }, { name: "click", duration: 48 }, { name: "keydown", duration: 24 }, { name: "pointerdown", duration: 16 }]);
    expect(pageWork.take()).toMatchObject({ freezeMs: 180, clicks: 2, clickMs: 72 });
    expect(pageWork.recent()).toEqual({ freeze: 0.18, click: 36 });
    end(); expect(watchers).toEqual([]);
  });
  it("a click or a key says that somebody works; showing or hiding the page is told at once", () => {
    stub(); const turned = vi.fn(), end = watchPage({ ...NONE, turned });
    expect(pageWork.take().used).toBe(false);
    window.dispatchEvent(new Event("pointerdown")); document.dispatchEvent(new Event("visibilitychange"));
    expect(pageWork.take().used).toBe(true); expect(turned).toHaveBeenCalledTimes(1);
    end(); document.dispatchEvent(new Event("visibilitychange")); expect(turned).toHaveBeenCalledTimes(1);
  });
  it("closing or loading again is told, and coming back too", () => {
    stub(); const left = vi.fn(), back = vi.fn(), end = watchPage({ ...NONE, left, back });
    window.dispatchEvent(new Event("pagehide")); expect(left).toHaveBeenCalledTimes(1); expect(back).not.toHaveBeenCalled();
    window.dispatchEvent(new Event("pageshow")); expect(back).toHaveBeenCalledTimes(1);
    end(); window.dispatchEvent(new Event("pagehide")); expect(left).toHaveBeenCalledTimes(1);
  });
  it("a browser without these measures is no error", () => {
    vi.stubGlobal("PerformanceObserver", undefined);
    expect(() => watchPage(NONE)()).not.toThrow();
  });
});

describe("the running job", () => {
  it("is the one whose progress bar runs; a finished bar that stays on the page is none", () => {
    const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
    const bar = (status: string) => act(() => { root.render(<ProgressFrame prefix="register-svg" theme="svg" title="Registering" detail="" done={1} total={2} remaining={1} percent={50} leading={null} actions={null} status={status} />); });
    bar("running"); expect(pageWork.take()).toMatchObject({ used: true, doing: "Register icons" });
    bar("completed"); expect(pageWork.take()).toMatchObject({ used: false, doing: "" });
  });
});

describe("the timed jobs", () => {
  const sources = [...Array(12).keys()].map((i) => svgSource("", { dir: "icons", name: `icon${i}_AI.png` }));
  const refs = (root: FakeDir) => ({ root: { current: root }, metas: new Map(), abort: { current: null }, queue: { current: [] }, key: { current: null }, scanKey: { current: null }, seq: { current: SCAN_IDLE } });
  async function folder(): Promise<FakeDir> {
    const root = new FakeDir("root"), icons = new FakeDir("icons"); root.children.set("icons", icons);
    for (const s of sources) { icons.children.set(s.name, new FakeFile(s.name, 20, 3100, "a")); icons.children.set(`${s.base}.png`, new FakeFile(`${s.base}.png`, 20, 2100, "b")); await saveMetaAt(root, s.metaPath, pairMetaFor(s, [svgVersion(svgPathFor(s, 1))], "approved")); }
    return root;
  }
  it("opening a folder is timed when its rows are shown", async () => {
    const none = () => undefined;
    await scanSources(refs(await folder()) as never, { setRootName: none, setRows: none, setDiscovery: none, setBusy: none, setRootToken: none, say: none } as never);
    expect(pageWork.take().jobs).toMatchObject([{ name: "Open a folder", items: 12 }]);
  });
  it("approving many is timed; declining is not", async () => {
    const root = await folder(), r = refs(root), rows = sources.map((s) => { const meta = pairMetaFor(s, [svgVersion(svgPathFor(s, 1))], "approved"); r.metas.set(s.id, meta); return toRow(s, meta, false); });
    const ctx = { rows, refs: r, setRowsFn: (fn: (all: SvgRow[]) => SvgRow[]) => { rows.splice(0, rows.length, ...fn(rows)); }, say: () => undefined, hist: { push: () => undefined } } as never;
    const ids = sources.map((s) => s.id);
    await decideReview(ctx, ids, "declined"); expect(pageWork.take().jobs).toEqual([]);
    await decideReview(ctx, ids, "approved"); expect(pageWork.take().jobs).toMatchObject([{ name: "Approve icons", items: 12 }]);
  });
});
