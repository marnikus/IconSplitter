// @vitest-environment happy-dom
// "Why did Adobe not accept these?" — tab Not accepted, start to end, on the
// stand-in page with the real in-page steps: each file pressed once, its reason
// read, the newest N only, other languages, slow and silent answers, sign-in, Cancel.

import { afterEach, describe, expect, it } from "vitest";
import { runAdobeDeclined, type DeclinedProgress } from "../tools/bridge/adobeweb/declined.mjs";
import { cdpAdobePage, tabUrl } from "../tools/bridge/adobeweb/page.mjs";
import { parseDeclined } from "../tools/bridge/adobeweb/routes.mjs";
import { createAdobeRuns } from "../tools/bridge/adobeweb/run.mjs";
import { fakeDeclinedFile, fakeDeclinedFiles } from "./fixtures/adobeweb/fakestate.mjs";
import { FAST, localDeclined, localSite } from "./fixtures/adobeweb/localpage";

afterEach(() => { document.body.innerHTML = ""; });
const names = (files: Array<{ name: string }>) => files.map((f) => f.name);

describe("reading tab Not accepted", () => {
  it("reads name, date and the reason's number of every file, and changes nothing", async () => {
    const { page, site, calls } = localDeclined([fakeDeclinedFile(1), fakeDeclinedFile(2, { cause: 9, label: "Qualitätsprobleme" })]);
    const out = await runAdobeDeclined(page, { count: 100 }, FAST);
    expect(out).toEqual({
      ok: true, checked: 2, total: 2, unread: 0, steps: ["signed-in", "opened"], files: [
        { id: "8000000001", name: "0001-icon_1_v1.eps", date: "2026-12-19T23:00:00.000Z", cause: 8, label: "Ähnlicher Inhalt" },
        { id: "8000000002", name: "0002-icon_2_v1.eps", date: "2026-12-19T22:00:00.000Z", cause: 9, label: "Qualitätsprobleme" }],
    });
    expect(calls).toEqual(["uploads/rejected 1"]);
    expect(site.asked).toEqual(["8000000001", "8000000002"]);
  });

  it("reads only the newest files the user asked for, over as many pages as needed", async () => {
    const { page, calls } = localDeclined(fakeDeclinedFiles(230));
    const live: DeclinedProgress[] = [];
    const out = await runAdobeDeclined(page, { count: 120 }, { ...FAST, onProgress: (p) => { live.push(p); } });
    expect(out).toMatchObject({ ok: true, checked: 120, total: 230 });
    expect(new Set(names(out.files)).size).toBe(120);
    expect(names(out.files).at(-1)).toBe("0120-icon_120_v1.eps");
    expect(calls).toEqual(["uploads/rejected 1", "uploads/rejected 2"]);
    expect(live.at(-1)).toMatchObject({ phase: "reasons", checked: 120, total: 120 });
  }, 30_000);

  it("reads all files when fewer are there, and says so when the tab is empty", async () => {
    expect(await runAdobeDeclined(localDeclined(fakeDeclinedFiles(100)).page, { count: 500 }, FAST)).toMatchObject({ ok: true, checked: 100, total: 100 });
    expect(await runAdobeDeclined(localDeclined([]).page, { count: 500 }, FAST)).toMatchObject({ ok: true, checked: 0, total: 0, files: [] });
  }, 30_000);

  it("never takes the reason of the file before for the next one", async () => {
    const files = [fakeDeclinedFile(1, { cause: 2 }), fakeDeclinedFile(2, { cause: 9, noThumb: true }), fakeDeclinedFile(3, { cause: 37 })];
    const out = await runAdobeDeclined(localDeclined(files, { keepsOld: true }).page, { count: 10 }, FAST);
    expect(out.files.map((f) => f.cause)).toEqual([2, 9, 37]);
    const copies = await runAdobeDeclined(localDeclined(files, { oldCopy: true, wordCause: true }).page, { count: 10 }, FAST);
    expect(copies.files.map((f) => [f.name, f.cause])).toEqual([["0001-icon_1_v1.eps", 2], ["0002-icon_2_v1.eps", 9], ["0003-icon_3_v1.eps", 37]]);
  });

  it("still tells name and Adobe's words when the page's own data cannot be read", async () => {
    const out = await runAdobeDeclined(localDeclined([fakeDeclinedFile(1)], { noReact: true }).page, { count: 10 }, FAST);
    expect(out.files).toEqual([{ id: "8000000001", name: "0001-icon_1_v1.eps", date: null, cause: null, label: "Ähnlicher Inhalt" }]);
  });

  it("goes on past a file without an answer, and stops when Adobe answers no more", async () => {
    const one = await runAdobeDeclined(localDeclined(fakeDeclinedFiles(4, (n) => ({ silent: n === 2 }))).page, { count: 10 }, FAST);
    expect(one).toMatchObject({ ok: true, checked: 3, unread: 1 });
    const all = await runAdobeDeclined(localDeclined(fakeDeclinedFiles(9, (n) => ({ silent: n > 2 }))).page, { count: 10 }, FAST);
    expect(all).toMatchObject({ ok: false, code: "page", checked: 2, unread: 3 });
    expect(names(all.files)).toHaveLength(2); // what was read is kept
  });

  it("waits for the sign-in, and opens the tab again when Adobe shows another one", async () => {
    const { page, calls } = localDeclined([fakeDeclinedFile(1)], { signedOutLoads: 1, elsewhereLoads: 1 });
    const phases: string[] = [];
    const going = runAdobeDeclined(page, { count: 10 }, { ...FAST, onProgress: (p) => { phases.push(p.phase); } });
    setTimeout(() => { void page.open(1); }, 60); // the person signed in: Adobe loads a page of its own choice
    expect(await going).toMatchObject({ ok: true, checked: 1 });
    expect(phases).toContain("sign-in");
    expect(calls.length).toBeGreaterThanOrEqual(3);
  });

  it("stops on Cancel and keeps what it has read", async () => {
    const stop = new AbortController();
    const out = await runAdobeDeclined(localDeclined(fakeDeclinedFiles(50)).page, { count: 50 }, {
      ...FAST, signal: stop.signal, onProgress: (p) => { if (p.checked === 5) stop.abort(); } });
    expect(out).toMatchObject({ ok: false, code: "cancelled", checked: 5 });
    expect(out.files).toHaveLength(5);
  });
});

describe("the helper's side", () => {
  it("opens the tab in the page's own language", () => {
    expect(tabUrl("https://a.example", "/uk/uploads", "uploads/rejected", 1)).toBe("https://a.example/uk/uploads/rejected?limit=100&page=1");
    expect(tabUrl("https://a.example", "/uploads", "uploads/rejected", 3)).toBe("https://a.example/uploads/rejected?limit=100&page=3");
    expect(tabUrl("https://a.example", "/uk/uploads", "uploads", 1)).toBe("https://a.example/uk/uploads");
    expect(typeof cdpAdobePage).toBe("function");
  });

  it("takes only a sensible number of files", () => {
    expect(parseDeclined('{"count":200}')).toEqual({ ok: true, want: { job: "declined", count: 200 } });
    for (const bad of ['{"count":0}', '{"count":"9"}', '{"count":2.5}', '{"count":10001}', "{}", "no"]) expect(parseDeclined(bad)).toMatchObject({ ok: false });
  });

  it("shares the one run at a time with Adobe submit, and names its job", async () => {
    const page = { ...localSite([]).page, declined: localDeclined([fakeDeclinedFile(1)]).page };
    const runs = createAdobeRuns({ open: async () => ({ ok: true, page, close: () => undefined }), timing: FAST });
    const run = runs.start({ job: "declined", count: 10 });
    if (!run.ok) throw new Error("not started");
    expect(runs.look(run.runId)).toMatchObject({ job: "declined", state: "running" });
    expect(runs.start({ category: "10432", ai: "yes" })).toMatchObject({ ok: false, code: "busy" });
    await run.finished;
    expect(runs.look(run.runId)).toMatchObject({ job: "declined", state: "ended", result: { ok: true, checked: 1 } });
  });
});
