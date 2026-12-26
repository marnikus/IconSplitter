// @vitest-environment happy-dom
// The look of ⏱ Auto upload at 123RF: how many files are in Pending and how many in Draft. It presses
// nothing, and never answers with a number it did not read for certain: files are uploaded on it.

import { afterEach, describe, expect, it, vi } from "vitest";
import { runRf123Counts } from "../tools/bridge/rf123web/counts.mjs";
import type { Rf123Page } from "../tools/bridge/rf123web/page.mjs";
import { parseCounts } from "../tools/bridge/rf123web/routes.mjs";
import { createRf123Runs } from "../tools/bridge/rf123web/run.mjs";
import { fakeFiles } from "./fixtures/rf123web/fakestate.mjs";
import { FAST, localRf123 } from "./fixtures/rf123web/localpage";

afterEach(() => { document.body.innerHTML = ""; });

/** The page as it is, with another number in tab Pending at each reading. */
const pendingSays = (page: Rf123Page, say: (nth: number) => number | null): Rf123Page => {
  let nth = 0;
  return { ...page, read: async () => { const r = await page.read(); return r === null ? r : { ...r, counts: { ...r.counts, pending: say(nth += 1) } }; } };
};

describe("runRf123Counts", () => {
  it("reads both tabs in one look and presses nothing", async () => {
    const { page, site, calls } = localRf123({ draft: fakeFiles(3), ftp: fakeFiles(2, 9) }, { pending: 47, pageSize: 2 });
    const phases: string[] = [];
    const out = await runRf123Counts(page, {}, { ...FAST, onProgress: (p) => phases.push(p.phase) });
    expect(out).toEqual({ ok: true, inReview: 47, inNew: 3, blocked: null, steps: ["signed-in", "opened"] });
    expect([calls, site.submits, site.terms, site.notes]).toEqual([["open"], [], 0, []]);
    expect(phases).toContain("loading");
  });

  it("counts empty tabs as 0", async () => {
    expect(await runRf123Counts(localRf123({}).page, {}, FAST)).toMatchObject({ ok: true, inReview: 0, inNew: 0 });
  });

  it("does not believe a 0 that was only there before the number came", async () => {
    const { page } = localRf123({ draft: fakeFiles(1) });
    expect(await runRf123Counts(pendingSays(page, (nth) => (nth < 4 ? 0 : 64)), {}, FAST)).toMatchObject({ ok: true, inReview: 64 });
  });

  it("gives no number when it is another one each time, or none at all, and says so", async () => {
    const { page } = localRf123({ draft: fakeFiles(1) });
    expect(await runRf123Counts(pendingSays(page, (nth) => Math.max(3, nth)), {}, { ...FAST, loadMs: 60 })).toMatchObject({ ok: false, code: "page", inReview: null, inNew: null });
    expect(await runRf123Counts(pendingSays(page, () => null), {}, { ...FAST, fieldMs: 30 })).toMatchObject({ ok: false, code: "page", inReview: null, reason: expect.stringMatching(/how many files are in tab Pending/) });
  });

  it("says so when nobody signs in", async () => {
    expect(await runRf123Counts(localRf123({}, { signedOutLoads: 999 }).page, {}, { ...FAST, loginMs: 60 })).toMatchObject({ ok: false, code: "auth", inReview: null, inNew: null });
  });
});

describe("the helper's run", () => {
  it("has its own name and its own request", async () => {
    const runs = createRf123Runs({ open: async () => ({ ok: true, page: localRf123({ draft: fakeFiles(2) }, { pending: 12 }).page, close: vi.fn() }), timing: FAST });
    const asked = parseCounts();
    const run = runs.start(asked.want);
    if (!run.ok) throw new Error("not started");
    expect(await run.finished).toMatchObject({ ok: true, inReview: 12, inNew: 2 });
    expect(runs.look("")).toMatchObject({ job: "rf123-counts", state: "ended" });
  });
});
