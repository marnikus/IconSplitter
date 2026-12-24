// @vitest-environment node
// file_load_pool.test.ts — RULE 28 in the other tabs (2026-12-15). Lists load
// their previews one small read per row; those reads are counted together on
// ONE bar ("Loading previews · N of M", lib/fileload `pooledFileLoad` →
// lib/previewload). The bar opens only when the reads take longer than the
// delay, grows while more rows ask, and starts from zero for the next burst.
// The second block pins the wiring of every read the 2026-12-15 audit found.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { activities } from "../src/lib/activity";
import { pooledFileLoad } from "../src/lib/fileload";

const labels = () => activities.list().map((a) => a.label);
const gate = <T,>() => { let open!: (v: T) => void; let fail!: (e: unknown) => void; const p = new Promise<T>((a, b) => { open = a; fail = b; }); return { p, open, fail }; };
const flush = async () => { for (let i = 0; i < 4; i += 1) await Promise.resolve(); };

beforeEach(() => { activities.clear(); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); activities.clear(); });

describe("pooledFileLoad — many small reads, one bar", () => {
  it("counts the reads of a burst together and closes when the last one settles", async () => {
    const track = pooledFileLoad("previews", "Loading previews", 250);
    const a = gate<string>(), b = gate<string>(), c = gate<string>();
    const got = track(a.p);
    void track(b.p);
    expect(labels()).toEqual([]); // quick reads never flash a bar
    a.open("A");
    await flush();
    expect(await got).toBe("A");
    vi.advanceTimersByTime(250);
    expect(labels()).toEqual(["Loading previews · 1 of 2"]);
    void track(c.p); // one more row scrolled in: the same bar grows
    b.open("B");
    await flush();
    vi.advanceTimersByTime(100);
    c.open("C");
    await flush();
    expect(labels()).toEqual([]);
  });

  it("a failed read settles like any other and still rejects for its caller; the next burst starts from zero", async () => {
    const track = pooledFileLoad("previews", "Loading previews", 0);
    const bad = gate<string>();
    const res = track(bad.p);
    bad.fail(new Error("gone"));
    await expect(res).rejects.toThrow("gone");
    await flush();
    expect(labels()).toEqual([]);
    const next = gate<string>();
    void track(next.p);
    expect(labels()).toEqual(["Loading previews · 0 of 1"]);
    void track(gate<string>().p);
    next.open("x");
    await flush();
    vi.advanceTimersByTime(100);
    void track(gate<string>().p);
    expect(activities.list()[0]).toMatchObject({ done: 1, total: 3 });
  });
});

describe("the audited reads are wired", () => {
  const WIRED: Array<[file: string, call: RegExp, what: string]> = [
    ["src/selection/thumbs.ts", /trackPreviewRead\(/, "image thumbnails of Selection V2 / Generate SVG rows"],
    ["src/svg/usesvgtext.ts", /trackPreviewRead\(inTurn\(.*readSvgText\(/, "SVG previews of Generate SVG / Upload / Stock rows"],
    ["src/batch/useBatch.ts", /trackPreviewRead\(/, "Batch row thumbnails"],
    ["src/stockupload/StockUploadPreview.tsx", /trackPreviewRead\(readBytesAt\(/, "Stock Upload raster previews"],
    ["src/stockupload/StockUploadHistoryFiles.tsx", /trackPreviewRead\(loadHistoryPreviewUrl\(/, "upload history thumbnails"],
    ["src/svg/tailcut/cutactions.ts", /beginFileLoad\("svg", "Reading SVGs for the tail cutter"/, "tail cutter"],
    ["src/svg/regencodes.ts", /beginFileLoad\("svg", "Reading the SVG codes"/, "regenerate confirmation"],
    ["src/upload/metapreview.ts", /beginFileLoad\("upload", "Preparing the preview images"/, "metadata confirmation"],
    ["src/svg/usefoldermembership.ts", /beginFileLoad\("svg", "Checking which folder holds each icon"/, "combined-folder membership"],
    ["src/state/HistoryProvider.tsx", /beginFileLoad\("history"/, "undo / redo that rewrites files"],
  ];
  it.each(WIRED)("%s", (file, call) => {
    expect(readFileSync(file, "utf8")).toMatch(call);
  });
});
