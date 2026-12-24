// @vitest-environment happy-dom
// The look of ⏱ Auto upload at Shutterstock: how many files are in Pending and how many in Not submitted. It
// presses nothing, and never answers with a number it did not read for certain: files are uploaded on it.

import { afterEach, describe, expect, it, vi } from "vitest";
import { runShutterCounts } from "../tools/bridge/shutterweb/counts.mjs";
import { parseCounts } from "../tools/bridge/shutterweb/routes.mjs";
import { createShutterRuns } from "../tools/bridge/shutterweb/run.mjs";
import { sightPage } from "../tools/bridge/shutterweb/sight.mjs";
import type { Picture } from "../tools/bridge/webdriver/eyes.mjs";
import { fakeUploads } from "./fixtures/shutterweb/fakestate.mjs";
import { FAST, localShutter } from "./fixtures/shutterweb/localpage";
import { card, painted, FRAME } from "./fixtures/shutterweb/painted";

afterEach(() => { document.body.innerHTML = ""; });

describe("runShutterCounts, in the page's code", () => {
  it("reads both tabs in one look and presses nothing", async () => {
    const { page, site, calls } = localShutter(fakeUploads(3), { pending: 47, pageSize: 2 });
    const phases: string[] = [];
    const out = await runShutterCounts(page, {}, { ...FAST, onProgress: (p) => phases.push(p.phase) });
    expect(out).toEqual({ ok: true, inReview: 47, inNew: 3, blocked: null, steps: ["signed-in", "opened"] });
    expect(calls).toEqual(["open"]);
    expect([site.submits, site.saves]).toEqual([[], 0]);
    expect(phases).toContain("loading");
  });

  it("counts empty tabs as 0", async () => {
    expect(await runShutterCounts(localShutter([]).page, {}, FAST)).toMatchObject({ ok: true, inReview: 0, inNew: 0 });
  });

  it("gives no number when the tab Pending has none, and says so", async () => {
    const { page } = localShutter(fakeUploads(1));
    const read = page.read.bind(page);
    const out = await runShutterCounts({ ...page, read: async () => { const r = await read(); return r === null ? r : { ...r, pending: null }; } }, {}, FAST);
    expect(out).toMatchObject({ ok: false, code: "page", inReview: null, reason: expect.stringMatching(/how many files are in tab Pending/) });
  });

  it("says so when nobody signs in", async () => {
    expect(await runShutterCounts(localShutter([], { signedOutLoads: 999 }).page, {}, { ...FAST, loginMs: 60 })).toMatchObject({ ok: false, code: "auth", inReview: null, inNew: null });
  });
});

describe("runShutterCounts, by looking", () => {
  /** `numbers(size)` = what is read in the brackets of Pending when the page is recognized at that size. */
  const looking = (numbers: (size: number | undefined) => string) => {
    const cards = card(90, 440, "0001-Minimal...teamwork.eps");
    const picture = (size?: number): Picture => painted(cards.rects, [...FRAME(1, 1, numbers(size)), ...cards.texts]);
    const click = vi.fn(async () => undefined);
    const hands = { click, away: async () => null, up: async () => null, press: async () => undefined, write: async () => undefined };
    const stage = { fit: async () => false, grow: async () => false, normal: async () => false };
    const eyes = { look: async (_cut?: number | null, size?: number) => picture(size), stop: vi.fn() };
    const page = sightPage({ eyes, hands, stage, address: async () => "http://127.0.0.1:1/portfolio/not_submitted/photo", go: async () => undefined, lookMs: 0 }, [], "http://127.0.0.1:1");
    return { page, click };
  };

  it("believes a number that two sizes of the picture agree on", async () => {
    const { page, click } = looking(() => "64");
    expect(await runShutterCounts(page, {}, FAST)).toMatchObject({ ok: true, inReview: 64, inNew: 1 });
    expect(click).not.toHaveBeenCalled();
  });

  it("does not believe the first one when the others say something else", async () => {
    const { page } = looking((size) => (size === 2 ? "14" : "64"));
    expect(await runShutterCounts(page, {}, FAST)).toMatchObject({ ok: true, inReview: 64 });
  });

  it("gives no number when every size says another one", async () => {
    const { page } = looking((size) => String(Math.round((size ?? 2) * 10)));
    expect(await runShutterCounts(page, {}, FAST)).toMatchObject({ ok: false, code: "page", inReview: null, inNew: null });
  });
});

describe("the helper's run", () => {
  it("has its own name, and lets go of the page it looked at", async () => {
    const { page } = localShutter(fakeUploads(2), { pending: 12 });
    const rest = vi.fn(async () => undefined), names = vi.fn();
    const runs = createShutterRuns({ open: async () => ({ ok: true, page: { ...page, bySight: (n: string[]) => { names(n); return { ...page, rest }; } }, close: () => undefined }), timing: FAST });
    for (const vision of [false, true]) {
      const run = runs.start({ job: "shutter-counts", vision });
      if (!run.ok) throw new Error("not started");
      expect(await run.finished).toMatchObject({ ok: true, inReview: 12, inNew: 2 });
    }
    expect(runs.look("")).toMatchObject({ job: "shutter-counts", state: "ended" });
    expect([names.mock.calls, rest.mock.calls.length]).toEqual([[[[]]], 1]);
  });

  it("takes a request with nothing but the way to look", () => {
    expect(parseCounts("{}")).toEqual({ ok: true, want: { job: "shutter-counts", vision: false } });
    expect(parseCounts("nonsense")).toMatchObject({ ok: false });
  });
});
