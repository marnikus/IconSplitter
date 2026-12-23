// @vitest-environment happy-dom
// The look of the auto upload at Adobe Stock: how many files are in review, how
// many are in New, and whether Adobe takes more. It must press nothing, and must
// never answer with a number it did not read.

import { afterEach, describe, expect, it } from "vitest";
import { runAdobeCounts } from "../tools/bridge/adobeweb/counts.mjs";
import { tabUrl } from "../tools/bridge/adobeweb/page.mjs";
import { createAdobeRuns } from "../tools/bridge/adobeweb/run.mjs";
import { fakeFile, fakeFiles } from "./fixtures/adobeweb/fakestate.mjs";
import { FAST, localCounts } from "./fixtures/adobeweb/localpage";

afterEach(() => { document.body.innerHTML = ""; });

describe("runAdobeCounts", () => {
  it("reads both tabs, Adobe's own totals first, and sends nothing", async () => {
    const { page, site, calls } = localCounts(fakeFiles(130), 480);
    const phases: string[] = [];
    const out = await runAdobeCounts(page, {}, { ...FAST, onProgress: (p) => phases.push(p.phase) });
    expect(out).toEqual({ ok: true, inReview: 480, inNew: 130, blocked: null, steps: ["signed-in", "opened"] });
    expect(calls).toEqual(["uploads/review 1", "uploads 1"]);
    expect(site.submits).toEqual([]);
    expect(phases).toEqual(expect.arrayContaining(["review", "new"]));
  });

  it("counts an empty tab as 0", async () => {
    expect(await runAdobeCounts(localCounts([], 0).page, {}, FAST)).toMatchObject({ ok: true, inReview: 0, inNew: 0 });
  });

  it("counts the files shown when Adobe gives no total, but never guesses a full page", async () => {
    expect(await runAdobeCounts(localCounts([fakeFile(1)], 40, { noContext: true }).page, {}, FAST)).toMatchObject({ ok: true, inReview: 40, inNew: 1 });
    document.body.innerHTML = "";
    const out = await runAdobeCounts(localCounts([fakeFile(1)], 100, { noContext: true }).page, {}, FAST);
    expect(out).toMatchObject({ ok: false, code: "page", inReview: null });
  });

  it("says when Adobe takes nothing more now", async () => {
    expect(await runAdobeCounts(localCounts([], 900, { limit: 0 }).page, {}, FAST)).toMatchObject({ ok: true, blocked: "limit" });
    expect(await runAdobeCounts(localCounts([], 0, { payout: false }).page, {}, FAST)).toMatchObject({ ok: true, blocked: "payout" });
  });

  it("waits for the user's sign-in, and says so when nobody signs in", async () => {
    const { page } = localCounts([], 7, { signedOutLoads: 1 });
    const going = runAdobeCounts(page, {}, FAST);
    setTimeout(() => { void page.review.open(1); }, 60); // the person signed in
    expect(await going).toMatchObject({ ok: true, inReview: 7 });
    document.body.innerHTML = "";
    expect(await runAdobeCounts(localCounts([], 7, { signedOutLoads: 999 }).page, {}, { ...FAST, loginMs: 60 })).toMatchObject({ ok: false, code: "auth", inReview: null });
  });

  it("is one of the helper's runs, by its own name", async () => {
    const { page } = localCounts(fakeFiles(2), 12);
    const runs = createAdobeRuns({ open: async () => ({ ok: true, page, close: () => undefined }), timing: FAST });
    const run = runs.start({ job: "counts" });
    if (!run.ok) throw new Error("not started");
    expect(await run.finished).toMatchObject({ inReview: 12, inNew: 2 });
    expect(runs.look("")).toMatchObject({ job: "counts", state: "ended" });
  });

  it("asks for tab In review in the page's own language", () => {
    expect(tabUrl("https://a.b", "/uk/uploads", "uploads/review", 1)).toBe("https://a.b/uk/uploads/review?limit=100&page=1");
  });
});
