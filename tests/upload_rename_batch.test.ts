// upload_rename_batch.test.ts — the one loop behind ✎ Rename for upload in all
// three tabs (2026-12-08, user, 998 icons: "it should never take so long").
// Per item the old loops waited a timer tick, rewrote the whole saved name list
// (waking every row) and updated the whole table. Now a few items run at once,
// the page gets a breath only when one is due, and the tab's state is applied
// ONCE at the end — also after a cancel.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RENAME_LANES, runRenameBatch } from "../src/upload/renamebatch";
import { cancelRenameRun, resetAllRenameProgress } from "../src/upload/renameprogress";
import { clearUploadNamesInMemory, getUploadName, setUploadNamesBatch, subscribeUploadNames } from "../src/upload/uploadnamestore";

const items = (n: number) => Array.from({ length: n }, (_, i) => `icon-${i}`);
beforeEach(() => { localStorage.clear(); clearUploadNamesInMemory(); resetAllRenameProgress(); });

describe("the shared rename batch", () => {
  it("runs a few items at once — never more than the lanes — and counts every outcome", async () => {
    let inFlight = 0, peak = 0;
    const summary = await runRenameBatch({
      source: "upload", items: items(40), label: (x) => x, flush: () => undefined,
      rename: async () => { inFlight += 1; peak = Math.max(peak, inFlight); await Promise.resolve(); await Promise.resolve(); inFlight -= 1; return { kind: "disk" }; },
    });
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(RENAME_LANES);
    expect(summary.changed).toBe(40);
  });

  it("does not wait a timer tick per item: 500 quick items take no more than a handful of breaths", async () => {
    const ticks = vi.spyOn(globalThis, "setTimeout");
    await runRenameBatch({ source: "upload", items: items(500), label: (x) => x, flush: () => undefined, rename: async () => ({ kind: "disk" }) });
    expect(ticks.mock.calls.length).toBeLessThan(50); // it was one per item: 500
    ticks.mockRestore();
  });

  it("the tab's state is applied ONCE: 300 renamed items are one name-store write and one notification", async () => {
    let woke = 0;
    const stop = subscribeUploadNames(() => { woke += 1; });
    const names: Array<{ id: string; uploadName: string | null; workName: string }> = [];
    let flushed = 0;
    await runRenameBatch({
      source: "upload", items: items(300), label: (x) => x,
      rename: async (id) => { names.push({ id, uploadName: `Name_of_${id.replace("-", "_")}`, workName: id }); return { kind: "disk" }; },
      flush: () => { flushed += 1; setUploadNamesBatch(names); },
    });
    stop();
    expect(flushed).toBe(1);
    expect(woke).toBe(1); // it was 300: every row re-read the list after every item
    expect(getUploadName("icon-299")).toBe("Name_of_icon_299");
  });

  it("a cancel stops taking new items, and what was renamed is still applied", async () => {
    const done: string[] = [];
    let flushed: string[] = [];
    const summary = await runRenameBatch({
      source: "upload", items: items(100), label: (x) => x,
      rename: async (id) => { done.push(id); if (done.length === 6) cancelRenameRun("upload"); return { kind: "disk" }; },
      flush: () => { flushed = [...done]; },
    });
    expect(done.length).toBeLessThan(100);
    expect(flushed).toEqual(done);
    expect(summary.msg).toMatch(/cancel|stopp/i);
  });

  it("one item that throws is a failure of that item only", async () => {
    const summary = await runRenameBatch({
      source: "upload", items: items(5), label: (x) => x, flush: () => undefined,
      rename: async (id) => { if (id === "icon-2") throw new Error("the folder refused"); return { kind: "disk" }; },
    });
    expect(summary.changed).toBe(4);
    expect(summary.msg).toMatch(/1 failed|the folder refused/);
  });
});
