// @vitest-environment happy-dom
// library_approval_retry.test.ts — a ✓ Approve click whose save to the database was refused is not lost (2026-12-30,
// src/library/approvalretry.ts, docs/current/sor/library-db-note.md; user: "it should never happened!!!!"). The click waits: its
// row says why, it is tried again by itself, and after the last try the row keeps the reason. Only the user's own click waits —
// nothing is taken from a folder by itself — and never against the database's own word: a newer decision ends the wait, and an
// icon the database took out (declined or removed) after the click stays out.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { serializePairMeta } from "../src/lib/pairmeta";
import { approvalRetryTiming, approvalWaitOf, resetApprovalRetry, retryApprovalsNow } from "../src/library/approvalretry";
import { followDecisions, type SyncIo } from "../src/library/approvalsync";
import { clearScanCaches } from "../src/svgBuilder/scancache";
import { setLibraryMode } from "../src/state/librarymode";
import { applySvgReviewPatch, onSvgReviewsWritten, type SvgReviewRec } from "../src/svg/reviewundo";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { pairFile } from "./helpers/pairfile";
import { svgVersion } from "./helpers/svgpair";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18v18H3z"/></svg>';

/** <root>/day/apple/ holds one approved pair. */
function folder(): { io: SyncIo; id: string; metaPath: string } {
  const root = new FakeDir("lib"), day = new FakeDir("day"), apple = new FakeDir("apple");
  root.children.set("day", day);
  day.children.set("apple", apple);
  const pair = pairFile("day/apple", "apple_AI.png", { versions: [svgVersion("day/apple/apple_AI.svg", { version: 1, review: "approved" })] }), meta = serializePairMeta(pair);
  apple.children.set("apple_AI.png", new FakeFile("apple_AI.png", 20, 3100, "ai"));
  apple.children.set("apple_AI.svg", new FakeFile("apple_AI.svg", SVG.length, 3400, SVG));
  apple.children.set("apple_AI.svg.json", new FakeFile("apple_AI.svg.json", meta.length, 3500, meta));
  const metaPath = "day/apple/apple_AI.svg.json";
  return { io: { placeOf: async () => ({ root, metaPath }) }, id: pair.id, metaPath };
}

let paths: string[] = [];
/** The helper: down, or answering; `removed`: what /library/icons/removed says (null = an older helper without it); `has`: icons the database has. */
function helper(state: "down" | { removed: Record<string, { at: string; declined: boolean }> | null; has?: string[] }): void {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const path = new URL(url).pathname;
    paths.push(path);
    if (state === "down") throw new TypeError("Failed to fetch");
    if (path === "/library/icons/removed" && state.removed === null) return new Response(JSON.stringify({ reason: "not found" }), { status: 404 });
    const icons = Object.fromEntries((state.has ?? []).map((id) => [id, [2, "9:9", "2026-12-30T10:00:00.000Z"]]));
    return new Response(JSON.stringify({ ok: true, available: true, saved: 1, removed: state.removed ?? {}, icons }), { status: 200 });
  }));
}

const approve = (f: ReturnType<typeof folder>, review: "approved" | "declined" = "approved", database = false) =>
  followDecisions([{ id: f.id, review, at: { handleKey: "x", metaPath: f.metaPath }, ...(database ? { database } : {}) }], f.io);
const later = (ms: number) => new Date(Date.now() + ms).toISOString();

beforeEach(() => { localStorage.clear(); clearScanCaches(); resetApprovalRetry(); paths = []; setLibraryMode("folder"); });
afterEach(() => { vi.unstubAllGlobals(); resetApprovalRetry(); });

describe("a ✓ Approve the database did not take", () => {
  it("waits, says why on its row, and is saved at the next try", async () => {
    const f = folder();
    helper("down");
    await approve(f);
    expect(approvalWaitOf(f.id)).toMatchObject({ state: "retrying", reason: expect.stringMatching(/helper is not running/) });
    helper({ removed: {} });
    await retryApprovalsNow();
    expect(paths).toContain("/library/icons/removed");
    expect(paths).toContain("/library/icons/put");
    expect(approvalWaitOf(f.id)).toBeNull();
  });

  it("an icon the database took out after the click stays out: the database's decision stands, and the row says so", async () => {
    const f = folder();
    helper("down");
    await approve(f);
    helper({ removed: { [f.id]: { at: later(60_000), declined: true } } });
    await retryApprovalsNow();
    expect(paths).not.toContain("/library/icons/put");
    expect(approvalWaitOf(f.id)).toMatchObject({ state: "failed", reason: expect.stringMatching(/declined/) });
    paths = [];
    await retryApprovalsNow();
    expect(paths).toEqual([]); // it waits no more
  });

  it("an icon taken out before the click is the click's to bring back", async () => {
    const f = folder();
    helper("down");
    await approve(f);
    helper({ removed: { [f.id]: { at: later(-60_000), declined: true } } });
    await retryApprovalsNow();
    expect(paths).toContain("/library/icons/put");
    expect(approvalWaitOf(f.id)).toBeNull();
  });

  it("a newer decision on the icon ends the wait", async () => {
    const f = folder();
    helper("down");
    await approve(f);
    await approve(f, "declined");
    expect(approvalWaitOf(f.id)).toBeNull();
    helper({ removed: {} });
    await retryApprovalsNow();
    expect(paths).not.toContain("/library/icons/put");
  });

  it("an older helper that cannot say what was taken out: nothing is tried, the row keeps the reason", async () => {
    const f = folder();
    helper("down");
    await approve(f);
    helper({ removed: null });
    await retryApprovalsNow();
    expect(paths).not.toContain("/library/icons/put");
    expect(approvalWaitOf(f.id)).toMatchObject({ state: "failed", reason: expect.stringMatching(/older/) });
  });

  it("after the last try the reason stays on the row", async () => {
    const f = folder(), tries = approvalRetryTiming.tries;
    approvalRetryTiming.tries = 2;
    try {
      helper("down");
      await approve(f);
      await retryApprovalsNow();
      expect(approvalWaitOf(f.id)?.state).toBe("retrying");
      await retryApprovalsNow();
      expect(approvalWaitOf(f.id)).toMatchObject({ state: "failed", reason: expect.stringMatching(/helper is not running/) });
    } finally { approvalRetryTiming.tries = tries; }
  });

  it("an icon the database has meanwhile (another window, an edit there) is never written over: the wait ends", async () => {
    const f = folder();
    helper("down");
    await approve(f);
    helper({ removed: {}, has: [f.id] });
    await retryApprovalsNow();
    expect(paths).not.toContain("/library/icons/put");
    expect(approvalWaitOf(f.id)).toBeNull();
  });

  it("a saved approval waits for nothing; a decision written into the database itself is followed by nobody", async () => {
    const f = folder();
    helper({ removed: {} });
    await approve(f);
    expect(approvalWaitOf(f.id)).toBeNull();
    setLibraryMode("database");
    helper("down");
    paths = [];
    await approve(f, "approved", true);
    expect([approvalWaitOf(f.id), paths]).toEqual([null, []]);
  });

  it("a ✓ written into its pair file is followed also when the switch went to 🗄 Database meanwhile", async () => {
    const f = folder();
    setLibraryMode("database"); // a batch of 📁 Folders that ended after the switch (world.ts lets it finish)
    helper({ removed: {} });
    await approve(f);
    expect(paths).toContain("/library/icons/put");
    expect(approvalWaitOf(f.id)).toBeNull();
  });
});

describe("where a decision was written travels with its news", () => {
  it("one written into the database is told as such; the follower then reads no folder and sends nothing", async () => {
    setLibraryMode("database");
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      paths.push(new URL(url).pathname);
      return new Response(JSON.stringify({ ok: true, icons: [{ id: "pair_db" }] }), { status: 200 });
    }));
    const heard: SvgReviewRec[][] = [], off = onSvgReviewsWritten((recs) => { heard.push([...recs]); });
    try { await applySvgReviewPatch({ recs: [{ id: "pair_db", review: "approved" }] }); } finally { off(); }
    expect(heard).toEqual([[{ id: "pair_db", review: "approved", database: true }]]);
    paths = [];
    await followDecisions(heard[0]);
    expect(paths).toEqual([]);
  });
});
