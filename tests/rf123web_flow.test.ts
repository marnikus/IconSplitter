// @vitest-environment happy-dom
// "✔ 123RF submit", start to end, on the pages the user pasted, with the real in-page
// steps: Upload content → Vectors → Commercial → Upload via FTP → check the list → Proceed →
// wait in Draft → select all → Submit (user, 2026-12-26).

import { afterEach, describe, expect, it } from "vitest";
import { runRf123Submit, type Rf123Progress, type Rf123Want } from "../tools/bridge/rf123web/flow.mjs";
import { missingOf } from "../tools/bridge/rf123web/folder.mjs";
import { fakeFile, fakeFiles, sentFor, type FakeFile } from "./fixtures/rf123web/fakestate.mjs";
import { FAST, localRf123 } from "./fixtures/rf123web/localpage";

const want = (files: FakeFile[] = [], patch: Partial<Rf123Want> = {}): Rf123Want => ({ sent: sentFor(files), ...patch });
const ids = (files: FakeFile[]) => files.map((f) => f.id).sort();
const presses = (calls: string[]) => calls.filter((c) => c !== "open");

afterEach(() => { document.body.innerHTML = ""; });

describe("the user's six steps", () => {
  it("takes 14 files in from FTP, waits for them in Draft and submits all on the page", async () => {
    const ftp = fakeFiles(14, 20), draft = [fakeFile(19)];
    const { page, site, calls } = localRf123({ ftp, draft }, { takeAtOnce: 5, arriveLoads: 4 });
    const phases: string[] = [];
    const out = await runRf123Submit(page, want(ftp), { ...FAST, onProgress: (p: Rf123Progress) => { if (phases.at(-1) !== p.phase) phases.push(p.phase); } });
    expect(out).toMatchObject({ ok: true, trial: false, taken: 14, submitted: 15, submits: 1, unsure: 0, stuck: [], inNew: 0, asked: [] });
    expect(presses(calls)).toEqual(["pressUpload", "pressVectors", "pressLicense", "pressFtp", "pressProceed", "pressSelectAll", "pressSubmit"]);
    expect(phases).toEqual(["loading", "ftp", "queue", "arriving", "choosing", "submitting", "verifying"]);
    expect(out.steps).toEqual(["signed-in", "opened", "vectors", "via-ftp", "queue", "proceed", "arrived", "chosen", "last-ready", "last-sent", "counted"]);
    expect([site.submits.map((s) => [...s].sort()), site.terms, site.pending, site.notes]).toEqual([[ids([...ftp, ...draft])], 1, 15, []]);
  });

  it("does everything but Submit in a test run; the real run after it finds an empty FTP folder and sends", async () => {
    const ftp = fakeFiles(3);
    const { page, site } = localRf123({ ftp });
    expect(await runRf123Submit(page, want(ftp, { stopBeforeSubmit: true }), FAST)).toMatchObject({ ok: true, trial: true, taken: 3, tried: 3, submitted: 0, inNew: 3, stuck: [] });
    expect(site.submits).toEqual([]);
    expect(await runRf123Submit(page, want(ftp), FAST)).toMatchObject({ ok: true, taken: 0, submitted: 3, inNew: 0, stuck: [] });
    expect(site.terms).toBe(1); // nothing was taken in, so nothing was agreed to
  });

  it.each([undefined, "completed", "stays"] as const)("sends what is in Draft when the FTP folder is empty (123RF shows: %s)", async (nothing) => {
    const { page, site } = localRf123({ draft: fakeFiles(2) }, { nothing });
    expect(await runRf123Submit(page, want(), FAST)).toMatchObject({ ok: true, taken: 0, submitted: 2, stuck: [], inNew: 0 });
    expect(site.terms).toBe(0);
  });

  it("says so when there is nothing at all", async () => {
    expect(await runRf123Submit(localRf123({}).page, want(), FAST)).toMatchObject({ ok: true, taken: 0, submitted: 0, submits: 0, stuck: [], inNew: 0 });
  });

  it("chooses Commercial when 123RF has Editorial chosen, and presses a button again that did nothing", async () => {
    const ftp = fakeFiles(1);
    const { page, site, calls } = localRf123({ ftp }, { editorial: true, deadOnce: ["upload-content-button", "goto-ftp-upload"] });
    expect(await runRf123Submit(page, want(ftp), FAST)).toMatchObject({ ok: true, submitted: 1 });
    expect(presses(calls).slice(0, 7)).toEqual(["pressUpload", "pressUpload", "pressVectors", "pickCommercial", "pressLicense", "pressFtp", "pressFtp"]);
    expect(site.notes).toEqual([]);
  });
});

describe("were all images uploaded?", () => {
  it("looks into the FTP folder again for files that are not in the list yet", async () => {
    const files = fakeFiles(5);
    const { page, site } = localRf123({ ftp: files.slice(0, 3) }, { afterRefresh: files.slice(3) });
    expect(await runRf123Submit(page, want(files), FAST)).toMatchObject({ ok: true, taken: 5, submitted: 5, stuck: [] });
    expect(site.notes).toEqual(["Refresh FTP"]);
  });

  it("names the ones that never come, and sends the others", async () => {
    const files = fakeFiles(5);
    const { page } = localRf123({ ftp: files.slice(0, 4) }, { refusedOnFtp: [files[0].name] });
    const out = await runRf123Submit(page, want(files), FAST);
    expect(out).toMatchObject({ ok: true, taken: 3, submitted: 3, inNew: 0 });
    expect(out.stuck).toEqual([
      { id: expect.any(String), name: files[0].name, away: true, reason: expect.stringMatching(/did not take it in from FTP/) },
      { id: expect.any(String), name: `${files[4].name}.eps`, away: true, reason: expect.stringMatching(/not in 123RF’s list/) },
    ]);
  });

  it("asks only for files sent since the oldest one in the list", () => {
    const sent = [...sentFor(fakeFiles(2, 1), 100), ...sentFor(fakeFiles(2, 3), 200), ...sentFor(fakeFiles(2, 5), 300)];
    const listed = ["0003-Icon_set_number_003", "0005-ICON_set_number_005"];
    expect(missingOf(sent, listed)).toEqual(["0004-Icon_set_number_004.eps", "0006-Icon_set_number_006.eps"]);
    expect(missingOf(sent, [])).toEqual([]); // taken in before, or by hand: nobody can tell
    expect(missingOf(sent, ["Something_else"])).toEqual([]);
  });

  it("stops with 123RF's own words when the queue does not get through, and agrees to nothing", async () => {
    const { page, site } = localRf123({ ftp: fakeFiles(2) }, { queueStatus: "Uploading 40%" });
    expect(await runRf123Submit(page, want(), FAST)).toMatchObject({ ok: false, code: "page", reason: expect.stringMatching(/queue did not finish.*Uploading 40%/), submitted: 0 });
    expect(site.terms).toBe(0);
  });
});

describe("tab Draft", () => {
  it("waits while the files come one after another", async () => {
    const ftp = fakeFiles(6);
    const { page, site } = localRf123({ ftp }, { arriveLoads: 3, arrivePerLoad: 2 });
    expect(await runRf123Submit(page, want(ftp), FAST)).toMatchObject({ ok: true, submitted: 6, submits: 1, stuck: [] });
    expect(site.submits).toHaveLength(1);
  });

  it("sends the others when some do not come in time, and counts those", async () => {
    const ftp = fakeFiles(5);
    const { page } = localRf123({ ftp }, { lost: 2 });
    const out = await runRf123Submit(page, want(ftp), FAST);
    expect(out).toMatchObject({ ok: true, taken: 5, submitted: 3, inNew: 0 });
    expect(out.stuck.map((f) => [f.away, f.name])).toEqual([[true, ""], [true, ""]]);
    expect(out.stuck[0].reason).toMatch(/not in tab Draft yet.*start this again/);
  });

  it("leaves what 123RF does not take, says why, and never sends it twice", async () => {
    const draft = fakeFiles(6, 1, (n) => ({ complete: n !== 2 }));
    const { page, site } = localRf123({ draft }, { refuse: [draft[4].id] });
    const out = await runRf123Submit(page, want(), FAST);
    expect(out).toMatchObject({ ok: true, submitted: 4, submits: 1, inNew: 2 });
    expect(out.stuck).toEqual([
      { id: draft[1].id, name: draft[1].id, reason: expect.stringMatching(/title, description or keywords/) },
      { id: draft[4].id, name: draft[4].id, reason: expect.stringMatching(/left it in Draft/) },
    ]);
    expect(site.submits).toHaveLength(1);
  });

  it("goes page by page, also past a page full of files 123RF does not take", async () => {
    const draft = fakeFiles(8);
    const { page, site } = localRf123({ draft }, { pageSize: 3, refuse: ids(draft).slice(0, 3) });
    expect(await runRf123Submit(page, want(), FAST)).toMatchObject({ ok: true, submitted: 5, inNew: 3 });
    expect(site.submits.map((s) => s.length)).toEqual([3, 3, 2]);
  });

  it("does not load the page again before 123RF has answered Submit or Proceed", async () => {
    const ftp = fakeFiles(3);
    const { page, site } = localRf123({ ftp }, { banner: "Tax forms are due", submitMs: 60, proceedMs: 30 });
    expect(await runRf123Submit(page, want(ftp), { ...FAST, proceedMs: 250 })).toMatchObject({ ok: true, taken: 3, submitted: 3, stuck: [] });
    expect(site.notes).toEqual([]);
  });

  it("stops when Submit cannot be pressed", async () => {
    const { page, site } = localRf123({ draft: fakeFiles(2) }, { deadSubmit: true });
    expect(await runRf123Submit(page, want(), { ...FAST, fieldMs: 60 })).toMatchObject({ ok: false, code: "page", reason: expect.stringMatching(/Submit button cannot be pressed/), submitted: 0, inNew: 2 });
    expect(site.submits).toEqual([]);
  });
});

describe("the person", () => {
  it("signs in, and is brought back to Draft from the page 123RF opens then", async () => {
    const { page } = localRf123({ draft: fakeFiles(1) }, { signedOutLoads: 1, homeLoads: 3 });
    const phases = new Set<string>();
    const run = runRf123Submit(page, want(), { ...FAST, onProgress: (p) => phases.add(p.phase) });
    setTimeout(() => { document.querySelector("#sidebar-button-login")?.remove(); }, 80); // the sign-in, by hand
    expect(await run).toMatchObject({ ok: true, submitted: 1 });
    expect(phases).toContain("sign-in");
  });

  it("is told when nobody signs in; the page is not loaded again under their hands", async () => {
    const { page, calls } = localRf123({}, { signedOutLoads: 99 });
    expect(await runRf123Submit(page, want(), { ...FAST, loginMs: 120 })).toMatchObject({ ok: false, code: "auth", reason: expect.stringMatching(/signed in to 123RF/) });
    expect(calls).toEqual(["open"]);
  });

  it("answers a pop-up the robot does not know; its words are kept", async () => {
    const { page } = localRf123({ draft: fakeFiles(2) }, { ask: "Do you own these files?" });
    const run = runRf123Submit(page, want(), { ...FAST, onProgress: (p) => { if (p.phase === "human") setTimeout(() => document.querySelector<HTMLElement>('[data-testid="ask-yes"]')?.click(), 5); } });
    expect(await run).toMatchObject({ ok: true, submitted: 2, asked: [{ text: "Do you own these files?" }] });
  });

  it("cancels while the robot waits in Draft: nothing is submitted", async () => {
    const ftp = fakeFiles(2), stop = new AbortController();
    const { page, site } = localRf123({ ftp }, { arriveLoads: 999 });
    const out = await runRf123Submit(page, want(ftp), { ...FAST, signal: stop.signal, onProgress: (p) => { if (p.phase === "arriving") stop.abort(); } });
    expect(out).toMatchObject({ ok: false, code: "cancelled", submitted: 0, taken: 2 });
    expect(site.submits).toEqual([]);
  });
});
