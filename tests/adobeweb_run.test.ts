// @vitest-environment happy-dom
// The helper's one Adobe run: one at a time, readable while it works and after
// it ended, cancellable by name, and on a fresh page when the window was closed.

import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ADOBE_NAMING, adobeHeaded, adobeOrigin, adobeProfileDir } from "../tools/bridge/adobeweb/browser.mjs";
import { parseStart } from "../tools/bridge/adobeweb/routes.mjs";
import { createAdobeRuns } from "../tools/bridge/adobeweb/run.mjs";
import { browserFix } from "../tools/bridge/webdriver/browser.mjs";
import { fakeFile } from "./fixtures/adobeweb/fakestate.mjs";
import { FAST, localSite } from "./fixtures/adobeweb/localpage";

const WANT = { category: "10432", ai: "yes" as const };
afterEach(() => { document.body.innerHTML = ""; });

describe("createAdobeRuns", () => {
  it("runs once at a time and keeps the result to be read later", async () => {
    const { page } = localSite([fakeFile(1)]);
    const keep = vi.fn(async () => null);
    const runs = createAdobeRuns({ open: async () => ({ ok: true, page, close: vi.fn(), keep }), timing: FAST });
    const first = runs.start(WANT);
    if (!first.ok) throw new Error("not started");
    expect(runs.busy()).toBe(true);
    expect(runs.start(WANT)).toMatchObject({ ok: false, code: "busy", runId: first.runId });
    expect(runs.look(first.runId)).toMatchObject({ state: "running", result: null });
    expect(runs.close()).toBe(false); // never under a working run
    await first.finished;
    expect(runs.busy()).toBe(false);
    expect(runs.look("")).toMatchObject({ runId: first.runId, state: "ended", result: { ok: true, submitted: 1 } });
    expect(runs.look("another")).toBeNull();
    expect(keep).toHaveBeenCalledTimes(1); // the sign-in survives a window closed by hand
  });

  it("counts as busy for a while after the end, so a helper restart cannot take the result away", async () => {
    let now = 1_000_000;
    const { page } = localSite([fakeFile(1)]);
    const runs = createAdobeRuns({ open: async () => ({ ok: true, page, close: vi.fn() }), timing: FAST, now: () => now });
    expect(runs.holds()).toBe(false);
    const run = runs.start(WANT);
    if (!run.ok) throw new Error("not started");
    expect(runs.holds()).toBe(true);
    await run.finished;
    expect(runs.busy()).toBe(false); // the next run may start …
    expect(runs.holds()).toBe(true); // … but the helper keeps the result
    now += 61_000;
    expect(runs.holds()).toBe(false);
  });

  it("cancels only the run it is asked to", async () => {
    const { page } = localSite([fakeFile(1)], { signedOutLoads: 99 });
    const runs = createAdobeRuns({ open: async () => ({ ok: true, page, close: vi.fn() }), timing: { ...FAST, loginMs: 5000 } });
    const run = runs.start(WANT);
    if (!run.ok) throw new Error("not started");
    expect(runs.cancel("another")).toBe(false);
    expect(runs.cancel(run.runId)).toBe(true);
    expect(await run.finished).toMatchObject({ ok: false, code: "cancelled" });
    expect(runs.cancel(run.runId)).toBe(false);
  });

  it("opens the browser again after its window was closed, and says why it cannot", async () => {
    let gone = false;
    const open = vi.fn(async () => ({ ok: true as const, page: localSite([fakeFile(1)]).page, close: vi.fn(), closed: () => gone }));
    const runs = createAdobeRuns({ open, timing: FAST });
    const run = async () => { const r = runs.start(WANT); if (!r.ok) throw new Error(r.reason); return r.finished; };
    await run();
    await run();
    expect(open).toHaveBeenCalledTimes(1);
    gone = true;
    await run();
    expect(open).toHaveBeenCalledTimes(2);

    const none = createAdobeRuns({ open: async () => ({ ok: false, code: "browser", reason: "no Chrome here" }) }).start(WANT);
    if (!none.ok) throw new Error("not started");
    expect(await none.finished).toMatchObject({ ok: false, code: "browser", reason: "no Chrome here", submitted: 0, stuck: [] });
  });
});

describe("what a start may ask for", () => {
  it("never assumes the AI answer or the category", () => {
    expect(parseStart(JSON.stringify(WANT))).toEqual({ ok: true, want: { ...WANT, byHand: [], stopBeforeSubmit: false } });
    expect(parseStart(JSON.stringify({ category: "10432" }))).toMatchObject({ ok: false, reason: expect.stringMatching(/generative AI/) });
    expect(parseStart(JSON.stringify({ category: "x", ai: "no" }))).toMatchObject({ ok: false });
    expect(parseStart("[]")).toMatchObject({ ok: false });
    expect(parseStart(null)).toMatchObject({ ok: false });
  });
});

describe("the browser of the run", () => {
  it("has its own names, its own visible profile, and only Adobe's address", () => {
    expect(browserFix(ADOBE_NAMING)).toContain("ADOBE_WEB_BROWSER");
    expect(browserFix(ADOBE_NAMING)).not.toMatch(/GETTY|AICHAT/);
    expect(adobeHeaded({})).toBe(true);
    expect(adobeOrigin({})).toBe("https://contributor.stock.adobe.com");
    expect(adobeOrigin({ ADOBE_WEB_ORIGIN: "https://evil.example" })).toBe("https://contributor.stock.adobe.com");
    expect(adobeOrigin({ ADOBE_WEB_ORIGIN: "http://127.0.0.1:5000/x" })).toBe("http://127.0.0.1:5000");
  });

  it("shares the Getty profile, so one Chrome remembers the sign-in of every stock", () => {
    const getty = { GETTY_WEB_PROFILE: "some/getty-profile", GETTY_WEB_HEADED: "1" };
    expect(adobeProfileDir(getty)).toBe(path.resolve("some/getty-profile"));
    expect(adobeProfileDir({ ...getty, ADOBE_WEB_PROFILE: "mine" })).toBe(path.resolve("mine")); // named on purpose
    expect(adobeProfileDir({})).toMatch(/adobe-stock-profile$/); // Getty keeps none
  });

  it("does not share it while only one of the two is visible: nobody could sign in to a hidden window", () => {
    expect(adobeProfileDir({ GETTY_WEB_PROFILE: "getty" })).toMatch(/adobe-stock-profile$/);
    expect(adobeProfileDir({ GETTY_WEB_PROFILE: "getty", GETTY_WEB_HEADED: "1", ADOBE_WEB_HEADLESS: "1" })).toMatch(/adobe-stock-profile$/);
  });
});
