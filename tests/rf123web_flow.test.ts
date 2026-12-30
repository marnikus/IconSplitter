// @vitest-environment happy-dom
// "✔ 123RF submit", start to end, on the pages the user pasted, with the real in-page
// steps: Upload content → Vectors → Commercial → Upload via FTP → check the list → Proceed →
// wait in Draft → select all → Submit (user, 2026-12-26).

import { afterEach, describe, expect, it } from "vitest";
import { runRf123Submit, type Rf123Progress, type Rf123Want } from "../tools/bridge/rf123web/flow.mjs";
import { missingOf } from "../tools/bridge/rf123web/folder.mjs";
import { fakeFiles, sentFor, type FakeFile } from "./fixtures/rf123web/fakestate.mjs";
import { FAST, localRf123 } from "./fixtures/rf123web/localpage";

const want = (files: FakeFile[] = [], patch: Partial<Rf123Want> = {}): Rf123Want => ({ sent: sentFor(files), ...patch });
const ids = (files: FakeFile[]) => files.map((f) => f.id).sort();
const presses = (calls: string[]) => calls.filter((c) => c !== "open");

afterEach(() => { document.body.innerHTML = ""; });

describe("the user's six steps", () => {
  it("takes 14 files in from FTP, waits for them in Draft and submits all on the page", async () => {
    const ftp = fakeFiles(14, 20);
    const { page, site, calls } = localRf123({ ftp }, { takeAtOnce: 5, arriveLoads: 4 });
    const phases: string[] = [];
    const out = await runRf123Submit(page, want(ftp), { ...FAST, onProgress: (p: Rf123Progress) => { if (phases.at(-1) !== p.phase) phases.push(p.phase); } });
    expect(out).toMatchObject({ ok: true, trial: false, taken: 14, submitted: 14, submits: 1, unsure: 0, stuck: [], inNew: 0, asked: [] });
    expect(presses(calls)).toEqual(["pressUpload", "pressVectors", "pressLicense", "pressFtp", "pressProceed", "pressSelectAll", "pressSubmit"]);
    expect(phases).toEqual(["loading", "ftp", "queue", "arriving", "choosing", "submitting", "verifying"]);
    expect(out.steps).toEqual(["signed-in", "opened", "vectors", "via-ftp", "queue", "proceed", "arrived", "chosen", "last-ready", "last-sent", "counted"]);
    expect([site.submits.map((s) => [...s].sort()), site.terms, site.pending, site.notes]).toEqual([[ids(ftp)], 1, 14, []]);
  });

  it("sends what already waits in Draft first, and only then looks into the FTP folder", async () => {
    const ftp = fakeFiles(4, 20), draft = fakeFiles(13);
    const { page, site, calls } = localRf123({ ftp, draft }, { arriveLoads: 2 });
    const phases: string[] = [], bar: Array<[number, number | null]> = [];
    const out = await runRf123Submit(page, want(ftp), { ...FAST, onProgress: (p: Rf123Progress) => { if (phases.at(-1) !== p.phase) { phases.push(p.phase); bar.push([p.round, p.total]); } } });
    expect(out).toMatchObject({ ok: true, taken: 4, submitted: 17, submits: 2, stuck: [], inNew: 0 });
    expect(site.submits.map((s) => [...s].sort())).toEqual([ids(draft), ids(ftp)]);
    expect(presses(calls)).toEqual(["pressSelectAll", "pressSubmit", "pressUpload", "pressVectors", "pressLicense", "pressFtp", "pressProceed", "pressSelectAll", "pressSubmit"]);
    expect(phases).toEqual(["loading", "choosing", "submitting", "verifying", "ftp", "queue", "arriving", "choosing", "submitting", "verifying"]);
    expect([bar[4][0], bar[7]]).toEqual([0, [1, 17]]); // no "round 1" while it is at the FTP folder; 13 + 4 in all
  });

  it("one that 123RF left in Draft before is not waited for among the new ones", async () => {
    const ftp = fakeFiles(3, 20), draft = fakeFiles(2);
    const { page, site } = localRf123({ ftp, draft }, { arriveLoads: 2, refuse: [draft[0].id] });
    expect(await runRf123Submit(page, want(ftp), FAST)).toMatchObject({ ok: true, taken: 3, submitted: 4, inNew: 1, stuck: [{ id: draft[0].id }] });
    expect(site.submits.map((s) => s.length)).toEqual([2, 3]);
  });

  it("says while the FTP folder looks empty that it is still looking", async () => {
    const said = new Set<string>();
    await runRf123Submit(localRf123({}).page, want(), { ...FAST, onProgress: (p) => { if (p.phase === "queue") said.add(p.name); } });
    expect([...said].join()).toMatch(/nothing there so far/);
  });

  it("skips 123RF's tutorial each time it comes, without calling anybody (user: \"click skip\")", async () => {
    const ftp = fakeFiles(2);
    const { page, site } = localRf123({ ftp, draft: fakeFiles(1, 9) }, { tour: true });
    expect(await runRf123Submit(page, want(ftp), FAST)).toMatchObject({ ok: true, submitted: 3, asked: [], stuck: [] });
    expect([site.notes.length > 1, new Set(site.notes)]).toEqual([true, new Set(["tutorial: skip"])]);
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

describe("the shorter way (user, 2026-12-26: \"already in drafts … do not need do step in ftp process\")", () => {
  const FTP = ["pressUpload", "pressVectors", "pressFtp"];
  const wentToFtp = (calls: string[]) => FTP.some((step) => calls.includes(step));

  it("submits at once when all files uploaded from here are in Draft already, and never looks into the FTP folder", async () => {
    const draft = fakeFiles(14);
    const { page, site, calls } = localRf123({ draft });
    const out = await runRf123Submit(page, want(draft, { due: 14 }), FAST);
    expect(out).toMatchObject({ ok: true, taken: 0, submitted: 14, submits: 1, stuck: [], inNew: 0, due: 14, settled: { at: 1000, left: 0, maybe: 0 } });
    expect([wentToFtp(calls), site.terms]).toEqual([false, 0]);
    expect(out.steps).toEqual(["signed-in", "opened", "chosen", "last-ready", "last-sent", "counted"]);
  });

  it("a test run needs no FTP folder then either", async () => {
    const draft = fakeFiles(3);
    const { page, site, calls } = localRf123({ draft });
    expect(await runRf123Submit(page, want(draft, { due: 3, stopBeforeSubmit: true }), FAST)).toMatchObject({ ok: true, trial: true, tried: 3, submitted: 0, settled: null });
    expect([wentToFtp(calls), site.submits]).toEqual([false, []]);
  });

  it("takes the others in when only some are in Draft; those are not called missing, and nobody waits for them", async () => {
    const files = fakeFiles(14);
    const { page, site } = localRf123({ draft: files.slice(0, 5), ftp: files.slice(5) });
    expect(await runRf123Submit(page, want(files, { due: 14 }), FAST)).toMatchObject({ ok: true, taken: 9, submitted: 14, stuck: [], inNew: 0, settled: { left: 0, maybe: 0 } });
    expect(site.notes).toEqual([]); // no "Refresh FTP" for files that are in Draft
  });

  it("looks into the FTP folder when what is in Draft may be left from before", async () => {
    const old = fakeFiles(2), ftp = fakeFiles(2, 20);
    const { page } = localRf123({ draft: old, ftp });
    expect(await runRf123Submit(page, want(ftp, { due: 2, maybe: 1 }), FAST)).toMatchObject({ ok: true, taken: 2, submitted: 4, stuck: [] });
  });

  it("does not stop at an empty FTP folder: one more look, back to Draft, and it waits there for what 123RF took by itself", async () => {
    const files = fakeFiles(6);
    const { page, site, calls } = localRf123({ draft: files.slice(0, 2) }, { underway: files.slice(2), arriveLoads: 6, arrivePerLoad: 3 });
    expect(await runRf123Submit(page, want(files, { due: 6 }), FAST)).toMatchObject({ ok: true, taken: 0, submitted: 6, stuck: [], inNew: 0, settled: { left: 0, maybe: 0 } });
    expect([site.notes, site.terms, calls.filter((c) => c === "pressFtp").length]).toEqual([["Refresh FTP"], 0, 1]);
  });

  it("sends what is there and says how many of the uploaded files are nowhere", async () => {
    const files = fakeFiles(5);
    const { page } = localRf123({ draft: files.slice(0, 2) });
    const out = await runRf123Submit(page, want(files, { due: 5 }), FAST);
    expect(out).toMatchObject({ ok: true, submitted: 2, inNew: 0, due: 5, settled: { at: 1000, left: 0, maybe: 3 } });
    expect(out.stuck).toHaveLength(3);
    expect(out.stuck[0]).toMatchObject({ away: true, name: "", reason: expect.stringMatching(/neither in 123RF’s FTP folder nor in tab Draft/) });
  });

  it("remembers what still has to go: files that came late, and after a stop those not sent", async () => {
    const ftp = fakeFiles(4);
    const late = await runRf123Submit(localRf123({ ftp }, { lost: 1 }).page, want(ftp, { due: 4 }), FAST);
    expect([late.submitted, late.stuck.length, late.settled]).toEqual([3, 1, { at: 1000, left: 1, maybe: 0 }]);
    const stopped = await runRf123Submit(localRf123({ draft: ftp }, { deadSubmit: true }).page, want(ftp, { due: 4 }), { ...FAST, fieldMs: 60 });
    expect(stopped).toMatchObject({ ok: false, settled: { at: 1000, left: 4, maybe: 0 } });
  });

  it("without a number from the app it looks into the FTP folder, waits for nobody and misses nothing", async () => {
    const { page, calls } = localRf123({ draft: fakeFiles(2) });
    const from = Date.now();
    expect(await runRf123Submit(page, want([], { due: null }), { ...FAST, restMs: 60_000 })).toMatchObject({ ok: true, submitted: 2, stuck: [], due: null, settled: { at: 0, left: 0, maybe: 0 } });
    expect([wentToFtp(calls), Date.now() - from < 20_000]).toEqual([true, true]);
  });
});

describe("in another language (user, 2026-12-26: \"can be also in cz language\")", () => {
  const CZECH = { completed: "Dokončeno", total: "Celkem: # souborů", submit: "Odeslat (#) fotografií" };

  it("goes the whole way in Czech, without waiting for an English word", async () => {
    const ftp = fakeFiles(14);
    const { page, site } = localRf123({ ftp }, { words: CZECH, takeAtOnce: 5, arriveLoads: 2 });
    const from = Date.now();
    expect(await runRf123Submit(page, want(ftp), { ...FAST, queueMs: 60_000, settleMs: 60_000 })).toMatchObject({ ok: true, taken: 14, submitted: 14, stuck: [], inNew: 0 });
    expect([site.terms, Date.now() - from < 20_000]).toEqual([1, true]);
  });

  it("goes on with a word it does not know, once the whole list has stood still for a while", async () => {
    const ftp = fakeFiles(3);
    const { page } = localRf123({ ftp }, { words: { ...CZECH, completed: "Zakończono" } });
    expect(await runRf123Submit(page, want(ftp), { ...FAST, queueMs: 60_000, settleMs: 40 })).toMatchObject({ ok: true, taken: 3, submitted: 3, stuck: [] });
  });

  it("does not take such a word for the end while 123RF counts more files than it lists", async () => {
    const { page, site } = localRf123({ ftp: fakeFiles(3) }, { words: { completed: "Zakończono", total: "Celkem: 1#" } });
    expect(await runRf123Submit(page, want(), { ...FAST, settleMs: 10, queueMs: 120 })).toMatchObject({ ok: false, reason: expect.stringMatching(/did not finish.*Zakończono/) });
    expect(site.terms).toBe(0);
  });

  it("goes on when the person has pressed Proceed in the window themselves", async () => {
    const ftp = fakeFiles(4);
    const { page, calls } = localRf123({ ftp }, { queueStatus: "Čekejte", arriveLoads: 3 });
    const run = runRf123Submit(page, want(ftp), { ...FAST, settleMs: 60_000, queueMs: 60_000 });
    const hand = setInterval(() => { if (calls.includes("pressFtp")) document.querySelector<HTMLElement>("#goto-manage-content")?.click(); }, 60);
    expect(await run).toMatchObject({ ok: true, taken: 4, submitted: 4, stuck: [] });
    clearInterval(hand);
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
      { id: expect.any(String), name: files[0].name, away: true, unsuccessful: "refused", reason: expect.stringMatching(/did not take it in from FTP/) },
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

  it.each([undefined, "number"] as const)("loads Draft again when it does not get ready after Proceed (it shows: %s)", async (slowShows) => {
    const ftp = fakeFiles(14);
    const { page, site } = localRf123({ ftp }, { slowLoads: 2, slowShows });
    expect(await runRf123Submit(page, want(ftp), { ...FAST, loadMs: 40 })).toMatchObject({ ok: true, taken: 14, submitted: 14, stuck: [], inNew: 0 });
    expect(site.terms).toBe(1);
  });

  it("says what the tab showed when it never gets ready", async () => {
    const run = (slowShows?: "number") => { const ftp = fakeFiles(3); return runRf123Submit(localRf123({ ftp }, { slowLoads: 99, slowShows }).page, want(ftp), { ...FAST, loadMs: 80, draftMs: 200 }); };
    expect(await run()).toMatchObject({ ok: false, code: "page", taken: 3, submitted: 0, reason: expect.stringMatching(/Draft did not finish loading.*no number/) });
    expect(await run("number")).toMatchObject({ ok: false, code: "page", reason: expect.stringMatching(/says 3 files.*shows none/) });
  });

  it("waits for the last file 123RF still works on, and sends all together (user: \"it wait not enough\")", async () => {
    const ftp = fakeFiles(14);
    const { page, site } = localRf123({ ftp }, { slowLoads: 1, arrivePerLoad: 13, arriveLoads: 2 });
    expect(await runRf123Submit(page, want(ftp), { ...FAST, loadMs: 40 })).toMatchObject({ ok: true, taken: 14, submitted: 14, submits: 1, stuck: [] });
    expect(site.submits.map((s) => s.length)).toEqual([14]);
  });

  it("loads Draft again before it gives up, also when nothing was taken in", async () => {
    const { page } = localRf123({ draft: fakeFiles(2) }), open = page.open;
    let first = true;
    page.open = async () => { if (first) { first = false; document.body.innerHTML = '<ul id="manage-content-tabs"></ul>'; } else await open(); };
    expect(await runRf123Submit(page, want(), { ...FAST, loadMs: 40 })).toMatchObject({ ok: true, submitted: 2 });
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
