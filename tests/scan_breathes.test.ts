// @vitest-environment node
// scan_breathes.test.ts — a folder scan lets the page draw and follow the mouse (2026-12-26, src/lib/yield.ts `breather`;
// docs/current/sor/folder-reading.md). User: "micro freezing on Generate SVG tab as moving mouse". Read through the helper a
// scan waits for nothing: 72,398 files were one block of 0.5 to 3 s, and every group of pair files one of 30 ms.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FolderClient } from "../src/lib/diskclient";
import { openView } from "../src/lib/diskview";
import type { DirHandleLike, FileHandleLike } from "../src/lib/fs";
import { readDirTree } from "../src/lib/fs";
import { createLimiter } from "../src/lib/limiter";
import { pairEntries, pairEntriesInPieces } from "../src/lib/pairing";
import type { FileEntry } from "../src/lib/scan";
import { breather } from "../src/lib/yield";
import { clearPairCache } from "../src/selection/paircache";
import { loadPairFiles } from "../src/selection/pairstore";

/** Every look at the clock takes `step` ms: work without waiting, the same on every computer. */
const slowClock = (step: number) => { let at = 0; vi.spyOn(performance, "now").mockImplementation(() => (at += step)); };
/** How often the page got its turn while `work` ran. */
async function turnsDuring<T>(work: () => Promise<T>): Promise<{ turns: number; value: T }> {
  let turns = 0, on = true;
  const turn = () => { turns += 1; if (on) setImmediate(turn); }; // not a channel: Node empties one of 1,000 messages in a row
  setImmediate(turn);
  const value = await work();
  on = false;
  return { turns, value };
}
afterEach(() => { vi.restoreAllMocks(); clearPairCache(); });

/** A folder as the helper lists it: sizes and times are known, nothing is waited for. */
function listed(name: string, files: Record<string, string>, dirs: DirHandleLike[] = []): DirHandleLike {
  const texts = Object.entries(files).map(([file, text]): FileHandleLike => ({ kind: "file", name: file, stamp: () => ({ size: text.length, mtime: 5 }), getFile: async () => new File([text], file, { lastModified: 5 }) }) as unknown as FileHandleLike);
  const all: Array<DirHandleLike | FileHandleLike> = [...texts, ...dirs];
  const find = async (kind: string, wanted: string) => { const hit = all.find((h) => h.kind === kind && h.name === wanted); if (hit === undefined) throw new DOMException("no", "NotFoundError"); return hit; };
  return { kind: "directory", name, together: true, getDirectoryHandle: (n: string) => find("directory", n), getFileHandle: (n: string) => find("file", n),
    entries: async function* () { for (const h of all) yield [h.name, h]; } } as unknown as DirHandleLike;
}

describe("breathing", () => {
  it("nothing is waited for within the slice; after it everybody waits for the same turn, and goes on slice by slice", async () => {
    slowClock(1);
    const breathe = breather(8), done: number[] = [];
    const { turns } = await turnsDuring(() => Promise.all(Array.from({ length: 40 }, async (_, i) => { await breathe(); done.push(i); })));
    expect([...done].sort((a, b) => a - b)).toEqual(Array.from({ length: 40 }, (_, i) => i));
    expect(turns).toBeGreaterThanOrEqual(4);
    vi.spyOn(performance, "now").mockReturnValue(0);
    const quick = breather(8), one = await turnsDuring(async () => { for (let i = 0; i < 50; i += 1) await quick(); });
    expect(one.turns).toBe(0);
  });

  it("a walk over many folders gives the page its turn, and finds the same as before", async () => {
    slowClock(1);
    const root = listed("root", { "a.png": "x" }, Array.from({ length: 200 }, (_, i) => listed(`d${i}`, { "one.svg": "1", "two.png": "22" })));
    const { turns, value } = await turnsDuring(() => readDirTree(root, ["D7"]));
    expect(turns).toBeGreaterThanOrEqual(10);
    expect(value.children).toHaveLength(200); // a.png and 199 folders: d7 is ignored
    expect(value.children![0]).toEqual({ name: "a.png", dir: false, size: 1, mtime: 5, error: null });
    expect(value.children![200 - 1]).toEqual({ name: "d199", dir: true, children: [{ name: "one.svg", dir: false, size: 1, mtime: 5, error: null }, { name: "two.png", dir: false, size: 2, mtime: 5, error: null }] });
  });

  it("many pair files are parsed with turns for the page, also when they are remembered", async () => {
    slowClock(1);
    const names = Array.from({ length: 120 }, (_, i) => `i${i}.svg.json`), root = listed("root", Object.fromEntries(names.map((n) => [n, "{}"])));
    const entries = names.map((name): FileEntry => ({ name, relPath: name, dirPath: "", size: 2, mtime: 5, error: null }) as FileEntry);
    for (const time of ["first", "again"]) {
      const { turns, value } = await turnsDuring(() => loadPairFiles(root, entries));
      expect([time, value.size]).toEqual([time, 120]);
      expect(turns, time).toBeGreaterThanOrEqual(5);
    }
  });
});

describe("texts that arrive together", () => {
  it("are handed out with turns for the page: 200 of them in one go were 25 ms", async () => {
    slowClock(1);
    const names = Array.from({ length: 200 }, (_, i) => `i${i}.svg.json`), bytes = new TextEncoder().encode("{}");
    const client = { ready: async () => true, open: async () => "key", replace: async () => null,
      list: async () => [["", names.flatMap((n) => [n, 2, 5])]], read: async (_: string, files: string[]) => files.map(() => ({ bytes, mtime: 5 })) } as unknown as FolderClient;
    const root = { ...listed("root", {}), queryPermission: async () => "granted", getFileHandle: async () => ({}), removeEntry: async () => undefined } as unknown as DirHandleLike;
    const view = await openView(root, { client, pathOf: () => "C:/root" });
    if (!view.ok) throw new Error(view.why);
    const { turns, value } = await turnsDuring(() => Promise.all(names.map(async (n) => (await (await view.root.getFileHandle(n)).getFile()).text())));
    view.close();
    expect(value).toEqual(names.map(() => "{}"));
    expect(turns).toBeGreaterThanOrEqual(15);
  });
});

describe("the pairs of a big folder", () => {
  const entry = (relPath: string, mtime = 1): FileEntry => ({ relPath, name: relPath.split("/").pop()!, dirPath: relPath.split("/").slice(0, -1).join("/"), size: 1, mtime, error: null }) as FileEntry;
  const entries = [entry("b/Fog.png"), entry("b/fog_AI.png", 2), entry("b/fog_AI_2.png", 3), entry("a/alone.png"), entry("a/lost_AI.png"), entry("a/note.txt"), entry("a/SUN.PNG"), ...Array.from({ length: 5000 }, (_, i) => entry(`many/icon-${i}${i % 2 === 0 ? "" : "_AI"}.png`))];
  it("are the same in pieces, with turns for the page", async () => {
    const whole = pairEntries(entries);
    expect(whole.slice(0, 3).map((p) => [p.relDir, p.base, p.source?.relPath ?? null, p.ai?.relPath ?? null])).toEqual([["a", "alone", "a/alone.png", null], ["a", "lost", null, "a/lost_AI.png"], ["a", "SUN", "a/SUN.PNG", null]]);
    slowClock(5);
    const { turns, value } = await turnsDuring(() => pairEntriesInPieces(entries, breather(8)));
    expect(value).toEqual(whole);
    expect(turns).toBeGreaterThanOrEqual(3);
  });
});

describe("the queue of a limiter", () => {
  it("keeps the order and the limit, and forgets nobody", async () => {
    const limit = createLimiter(3), order: number[] = []; let running = 0, most = 0;
    await Promise.all(Array.from({ length: 5000 }, (_, i) => limit(async () => { running += 1; most = Math.max(most, running); order.push(i); await null; running -= 1; })));
    expect(most).toBe(3);
    expect(order).toEqual(Array.from({ length: 5000 }, (_, i) => i));
  });
  it("a place that becomes free belongs to the one waiting, not also to one who comes at that moment", async () => {
    const limit = createLimiter(3), later: Promise<void>[] = []; let running = 0, most = 0;
    const work = async () => { running += 1; most = Math.max(most, running); await null; running -= 1; };
    const first = Array.from({ length: 30 }, () => limit(work).then(() => { later.push(limit(work)); }));
    await Promise.all(first); await Promise.all(later);
    expect(most).toBe(3);
    expect(later).toHaveLength(30);
  });
});
