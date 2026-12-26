// @vitest-environment happy-dom
// pair_save.test.ts — decisions about many icons are saved together (2026-12-26, selection/pairsave.ts;
// docs/current/sor/folder-saving.md). User: "why saving review decisions take several minutes? fix bug". One file after
// another took ~205 ms each in the browser, 5 min 11 s for 1,516; an Undo also redrew the whole list once per icon.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadHandles } from "../src/batch/store";
import { withReview, type PairMeta } from "../src/lib/pairmeta";
import { writeDecisions } from "../src/selection/offline";
import { savePairFiles } from "../src/selection/pairsave";
import { loadMetaAt, saveMetaAt } from "../src/selection/pairstore";
import { applyReviewPatch, decideReview, type ReviewCtx } from "../src/svg/reviewact";
import { writeReviewsToFiles } from "../src/svg/reviewundo";
import { toRow } from "../src/svg/rowmodel";
import type { SvgRow } from "../src/svg/types";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { pairMetaFor, svgPathFor, svgSource, svgVersion } from "./helpers/svgpair";

vi.mock("../src/batch/store", async (importOriginal) => ({ ...await importOriginal<typeof import("../src/batch/store")>(), loadHandles: vi.fn(async () => null) }));
const handles = vi.mocked(loadHandles);

/** How many files are being written at this moment, and the most there were. */
const pace = { now: 0, most: 0 };
class SlowDir extends FakeDir {
  broken = "";
  override async getFileHandle(name: string, opts?: { create?: boolean }): Promise<FakeFile> {
    const file = await super.getFileHandle(name, opts), slow = Object.create(file) as FakeFile;
    slow.createWritable = async () => {
      if (this.broken !== "" && name.startsWith(this.broken)) throw new Error("locked");
      pace.now += 1; pace.most = Math.max(pace.most, pace.now);
      await new Promise((done) => setTimeout(done, 2));
      const w = await file.createWritable();
      return { ...w, write: (b: Blob) => w.write(b), close: async () => { await w.close(); pace.now -= 1; } };
    };
    return slow;
  }
}

async function icons(n: number) {
  const root = new SlowDir("root"), metas = new Map<string, PairMeta>();
  const sources = Array.from({ length: n }, (_, i) => svgSource(`pair_${i}`, { dir: `d${i}`, name: `i${i}_AI.png` }));
  for (const s of sources) {
    root.children.set(s.metaPath.split("/")[0], new SlowDir(s.metaPath.split("/")[0]));
    metas.set(s.id, pairMetaFor(s, [svgVersion(svgPathFor(s, 1))]));
  }
  await Promise.all(sources.map((s) => saveMetaAt(root, s.metaPath, metas.get(s.id)!)));
  const drawn = { times: 0 }, said: string[] = [];
  const c = {
    rows: sources.map((s) => toRow(s, metas.get(s.id)!, false)), refs: { root: { current: root }, metas, abort: { current: null }, queue: { current: [] } } as unknown as ReviewCtx["refs"],
    setRowsFn(fn: (rows: SvgRow[]) => SvgRow[]) { drawn.times += 1; this.rows = fn(this.rows); },
    say: (m: string) => { said.push(m); }, hist: { push: () => undefined },
  };
  pace.now = 0; pace.most = 0;
  return { root, sources, metas, c, drawn, said, reviewAt: async (i: number) => (await loadMetaAt(root, sources[i].metaPath)).meta?.review };
}
beforeEach(() => { handles.mockReset(); handles.mockResolvedValue(null); localStorage.clear(); });

describe("pair files saved together", () => {
  it("several at once when the browser has to, never without a limit; each file is whole and no copy stays", async () => {
    const t = await icons(40);
    const failed = await savePairFiles(t.root, t.sources.map((s) => ({ path: s.metaPath, meta: withReview(t.metas.get(s.id)!, "declined") })));
    expect(failed.size).toBe(0);
    expect(pace.most).toBeGreaterThan(4);
    expect(pace.most).toBeLessThanOrEqual(8);
    expect([await t.reviewAt(0), await t.reviewAt(39)]).toEqual(["declined", "declined"]);
    expect([...(t.root.children.get("d7") as FakeDir).children.keys()]).toEqual(["i7_AI.svg.json"]);
  });

  it("names the files that could not be saved; the others are", async () => {
    const t = await icons(3);
    (t.root.children.get("d1") as SlowDir).broken = "i1";
    const saves = [0, 1, 2].map((i) => ({ path: t.sources[i].metaPath, meta: withReview(t.metas.get(`pair_${i}`)!, "approved") }));
    expect([...(await savePairFiles(t.root, [...saves, { path: "", meta: saves[0].meta }])).keys()].sort()).toEqual(["", "d1/i1_AI.svg.json"]);
    expect([await t.reviewAt(0), await t.reviewAt(1), await t.reviewAt(2)]).toEqual(["approved", "pending", "approved"]);
  });

  it("the last word counts for a file named twice", async () => {
    const t = await icons(1), at = (r: "approved" | "declined") => ({ path: t.sources[0].metaPath, meta: withReview(t.metas.get("pair_0")!, r) });
    await savePairFiles(t.root, [at("approved"), at("declined")]);
    expect(await t.reviewAt(0)).toBe("declined");
  });
});

describe("a decision about many icons, and its Undo", () => {
  it("writes them together and redraws the list once", async () => {
    const t = await icons(30);
    await decideReview(t.c, t.sources.map((s) => s.id), "approved");
    expect(pace.most).toBeGreaterThan(4);
    expect(t.drawn.times).toBe(1);
    expect(await t.reviewAt(29)).toBe("approved");
    pace.most = 0;
    expect(await applyReviewPatch(t.c, { recs: t.sources.map((s) => ({ id: s.id, review: "pending" as const })) })).toBe(true);
    expect(pace.most).toBeGreaterThan(4);
    expect(t.drawn.times).toBe(2);
    expect(await t.reviewAt(29)).toBe("pending");
    expect(t.c.rows.every((r) => r.review === "pending")).toBe(true);
  });

  it("says once how many could not be saved", async () => {
    const t = await icons(4);
    for (const d of ["d1", "d2"]) (t.root.children.get(d) as SlowDir).broken = "i";
    await decideReview(t.c, t.sources.map((s) => s.id), "approved");
    expect(t.said.filter((m) => /could not save/i.test(m))).toEqual(["Could not save the review for 2 items"]);
  });

  it("an Undo with no list open asks the browser for the folder once, not once per icon", async () => {
    const t = await icons(20);
    handles.mockResolvedValue({ source: t.root });
    const recs = t.sources.map((s) => ({ id: s.id, review: "declined" as const, at: { handleKey: "__svg__", metaPath: s.metaPath } }));
    expect(await writeReviewsToFiles(recs)).toBe(true);
    expect(handles).toHaveBeenCalledTimes(1);
    expect(pace.most).toBeGreaterThan(4);
    expect(await t.reviewAt(19)).toBe("declined");
    expect(await writeReviewsToFiles(recs)).toBe(false); // nothing left to change
  });
});

describe("Remove of many icons", () => {
  it("declines them together, and names those that are written", async () => {
    const t = await icons(30);
    const recs = t.sources.map((s) => ({ pair_id: s.id, source: null, ai_result: s.relPath, decision: "declined" as const, reviewed_at: "2026-12-26T10:00:00.000Z" }));
    (t.root.children.get("d3") as SlowDir).broken = "i3";
    const out = await writeDecisions([t.root], recs.map((r) => r.pair_id), { recs });
    expect(pace.most).toBeGreaterThan(4);
    expect(out.stalled).toBeNull();
    expect(out.written.map((w) => w.id)).toEqual(recs.map((r) => r.pair_id).filter((id) => id !== "pair_3"));
    expect((await loadMetaAt(t.root, t.sources[29].metaPath)).meta?.decision).toBe("declined");
  });
});
