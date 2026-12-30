// @vitest-environment happy-dom
// Vectors 123RF took in and works on for long (user, 2026-12-30: "some … can be uploaded but than it may have problems").
// They stand in its list "Upload unsuccessful" with "Vector is in process queue now.": that is no refusal. The ready files
// do not wait for them, they are looked for again, and what does not come in time is remembered for the next submit.

import { afterEach, describe, expect, it } from "vitest";
import { runRf123Submit, type Rf123Progress, type Rf123Want } from "../tools/bridge/rf123web/flow.mjs";
import { inWork } from "../tools/bridge/rf123web/folder.mjs";
import { fakeFiles, sentFor, type FakeFile, type Rf123Flags } from "./fixtures/rf123web/fakestate.mjs";
import { FAST, localRf123 } from "./fixtures/rf123web/localpage";

const want = (files: FakeFile[], patch: Partial<Rf123Want> = {}): Rf123Want => ({ sent: sentFor(files), due: files.length, ...patch });
/** For runs that end by themselves once all are there: a busy computer must not cut them short. */
const PATIENT = { ...FAST, draftMs: 20_000 };
const files = fakeFiles(12), SLOW = [files[0], files[7]], REST = files.filter((f) => !SLOW.includes(f));
const inWorkOf = (patch: Partial<NonNullable<Rf123Flags["inWork"]>> = {}) => ({ inWork: { names: SLOW.map((f) => f.name), looks: 1, then: "draft" as const, ...patch } });
const count = (calls: string[], what: string) => calls.filter((c) => c === what).length;

afterEach(() => { document.body.innerHTML = ""; });

describe("123RF's words about a file it did not finish", () => {
  it.each(["Vector is in process queue now.", "The vector is in the queue", "File is still processing", "Vektor je nyní ve frontě zpracování.", "Soubor se zpracovává"])("still in work: %s", (why) => { expect(inWork(why)).toBe(true); });
  it.each(["", "The vector is damaged.", "Failed to process the vector", "Processing error", "Error: could not be put in the process queue", "Duplicate file", "Zpracování se nezdařilo"])("no: %s", (why) => { expect(inWork(why)).toBe(false); });
});

describe("vectors 123RF still works on", () => {
  it("sends the ten that are ready at once, and the two others when they come", async () => {
    const { page, site, calls } = localRf123({ ftp: files }, inWorkOf());
    const said = new Set<string>();
    const out = await runRf123Submit(page, want(files), { ...PATIENT, onProgress: (p: Rf123Progress) => { if (p.phase === "arriving") said.add(p.name); } });
    expect(out).toMatchObject({ ok: true, taken: 12, submitted: 12, stuck: [], inNew: 0, settled: { at: 1000, left: 0, maybe: 0 } });
    expect([site.submits.map((s) => s.length), site.terms]).toEqual([[10, 2], 1]);
    expect([count(calls, "pressFtp") >= 2, count(calls, "pressProceed")]).toEqual([true, 1]);
    expect([...said].join("|")).toMatch(/0 of 2 · 123RF still works on 2/);
  });

  it("knows those of an earlier run (the user's picture): no refusal, no Proceed, sent as soon as they are in Draft", async () => {
    const { page, site } = localRf123({ ftp: SLOW, draft: REST }, inWorkOf({ before: true }));
    expect(await runRf123Submit(page, want(files), PATIENT)).toMatchObject({ ok: true, taken: 0, submitted: 12, stuck: [], inNew: 0, settled: { left: 0 } });
    expect([site.submits.map((s) => s.length), site.terms]).toEqual([[10, 2], 0]);
  });

  it("takes them in once more when they stand in the list of ready files afterwards", async () => {
    const { page, site, calls } = localRf123({ ftp: files }, inWorkOf({ then: "list" }));
    expect(await runRf123Submit(page, want(files), PATIENT)).toMatchObject({ ok: true, taken: 12, submitted: 12, stuck: [], inNew: 0 });
    expect([site.submits.map((s) => s.length), site.terms, count(calls, "pressProceed")]).toEqual([[10, 2], 2, 2]);
  });

  it("names those that do not get ready in time, and the next submit takes them from Draft", async () => {
    const { page, site } = localRf123({ ftp: files }, inWorkOf({ looks: 99 }));
    const out = await runRf123Submit(page, want(files), FAST);
    expect(out).toMatchObject({ ok: true, taken: 12, submitted: 10, inNew: 0, settled: { at: 1000, left: 2, maybe: 0 } });
    expect(out.stuck.map((f) => [f.name, f.away])).toEqual(SLOW.map((f) => [f.name, true]));
    expect(out.stuck[0].reason).toMatch(/still works on it.*comes to tab Draft by itself.*next submit/);
    site.draft.push(...site.working.splice(0));
    expect(await runRf123Submit(page, want(files, { due: 2 }), FAST)).toMatchObject({ ok: true, taken: 0, submitted: 2, stuck: [], settled: { left: 0 } });
  });

  it("tells 123RF's own words when it refuses one in the end; it is looked for once more the next time", async () => {
    const { page } = localRf123({ ftp: files }, inWorkOf({ then: "refuse" }));
    const out = await runRf123Submit(page, want(files), PATIENT);
    expect(out).toMatchObject({ ok: true, submitted: 10, settled: { left: 0, maybe: 2 } });
    expect(out.stuck.map((f) => f.reason)).toEqual(Array(2).fill("123RF did not take it in from FTP: “The vector is damaged.”"));
  });

  it("a later look that does not work is no failure of the run: what was ready is sent", async () => {
    const { page } = localRf123({ ftp: files }, inWorkOf({ looks: 99 })), first = page.vectors;
    let times = 0;
    page.vectors = async () => ((times += 1) > 1 ? false : first());
    expect(await runRf123Submit(page, want(files), { ...FAST, stepMs: 300 })).toMatchObject({ ok: true, submitted: 10, settled: { left: 2, maybe: 0 } });
    expect(times).toBeGreaterThan(1);
  });

  it("a test run does not wait for them", async () => {
    const { page, site } = localRf123({ ftp: files }, inWorkOf({ looks: 99 }));
    expect(await runRf123Submit(page, want(files, { stopBeforeSubmit: true }), FAST)).toMatchObject({ ok: true, trial: true, tried: 10, submitted: 0, settled: null });
    expect(site.submits).toEqual([]);
  });

  it("cancelled while it waits for them, it keeps them for the next submit", async () => {
    const stop = new AbortController(), { page } = localRf123({ ftp: files }, inWorkOf({ looks: 99 }));
    const out = await runRf123Submit(page, want(files), { ...PATIENT, signal: stop.signal, onProgress: (p) => { if (/still works on/.test(p.name)) stop.abort(); } });
    expect(out).toMatchObject({ ok: false, code: "cancelled", submitted: 10, settled: { left: 2 } });
  });
});
