// @vitest-environment happy-dom
// Files of an EARLIER upload that 123RF still lists under "Upload unsuccessful" (user, 2026-12-30: "it did upload all files and
// all is in pending status, but it still [is] reloading [the] page and can not finish"): 48 of 48 were sent, and the run went on
// waiting for two vectors of that morning. They are no part of what this run has to bring to review.

import { afterEach, describe, expect, it } from "vitest";
import { runRf123Submit, type Rf123Want } from "../tools/bridge/rf123web/flow.mjs";
import { fakeFiles, sentFor, type FakeFile, type Rf123Flags } from "./fixtures/rf123web/fakestate.mjs";
import { FAST, localRf123 } from "./fixtures/rf123web/localpage";

const NEW = fakeFiles(12), OLD = fakeFiles(2, 50), WORDS = "Vector is in process queue now.";
/** A run that waits for an old file does not end within the time of a test. */
const PATIENT = { ...FAST, draftMs: 20_000, lookMs: 5_000, restMs: 20_000 };
const want = (patch: Partial<Rf123Want> = {}): Rf123Want => ({ sent: [...sentFor(OLD, 500), ...sentFor(NEW, 1000)], since: 500, due: 12, ...patch });
/** 123RF never finishes what it works on. */
const NEVER: Rf123Flags = { inWork: { names: [], looks: 999, then: "draft" } };
const count = (calls: string[], what: string) => calls.filter((c) => c === what).length;
const names = (files: ReadonlyArray<{ name: string }> | undefined) => files?.map((f) => f.name);

function siteWith(old: { working?: FakeFile[]; refused?: FakeFile[] }, ftp: FakeFile[] = NEW, flags: Rf123Flags = {}) {
  const local = localRf123({ ftp }, { ...NEVER, ...flags });
  local.site.working.push(...old.working ?? []);
  local.site.refused.push(...old.refused ?? []);
  return local;
}

afterEach(() => { document.body.innerHTML = ""; });

describe("old files in 123RF's list of unsuccessful ones", () => {
  it("do not hold the run: it is over when all files of this upload are sent (the user's case)", async () => {
    const { page, site, calls } = siteWith({ working: OLD });
    const out = await runRf123Submit(page, want(), PATIENT);
    expect(out).toMatchObject({ ok: true, taken: 12, submitted: 12, stuck: [], inNew: 0, settled: { at: 1000, left: 0, maybe: 2 } });
    expect(out.leftover).toEqual(OLD.map((f) => ({ name: f.name, why: `123RF lists it under “Upload unsuccessful” and still works on it: “${WORDS}”`, unsuccessful: "queue" })));
    expect([site.submits.map((s) => s.length), count(calls, "pressFtp"), count(calls, "pressRefresh")]).toEqual([[12], 1, 0]);
  });

  it("nor do those it refused", async () => {
    const out = await runRf123Submit(siteWith({ refused: OLD }).page, want(), PATIENT);
    expect(out).toMatchObject({ ok: true, submitted: 12, stuck: [], settled: { left: 0, maybe: 2 } });
    expect(out.leftover?.map((f) => [f.unsuccessful, f.why])).toEqual(Array(2).fill(["refused", "123RF did not take it in from FTP: “The vector is damaged.”"]));
  });

  it("alone in the list they are like an empty folder: one refresh, back to Draft, the end", async () => {
    const { page, site, calls } = siteWith({ working: OLD }, []);
    const out = await runRf123Submit(page, want({ sent: sentFor(OLD, 500), due: 0 }), PATIENT);
    expect(out).toMatchObject({ ok: true, taken: 0, submitted: 0, stuck: [], settled: { left: 0, maybe: 2 } });
    expect([names(out.leftover), site.terms, count(calls, "pressRefresh")]).toEqual([names(OLD), 0, 1]);
  });

  it("do not hide a file of this upload that is missing in the list", async () => {
    const { page, calls } = siteWith({ working: OLD }, NEW.slice(0, 11), { afterRefresh: NEW.slice(11) });
    expect(await runRf123Submit(page, want(), PATIENT)).toMatchObject({ ok: true, taken: 12, submitted: 12, stuck: [] });
    expect(count(calls, "pressRefresh")).toBe(1);
  });

  it.each([["still works on", "working"], ["refused", "refused"]] as const)("the first copy of a file sent a second time, which 123RF %s, says nothing about the new one", async (_what, list) => {
    const { page } = siteWith({ [list]: [NEW[4]] });
    const out = await runRf123Submit(page, want({ sent: [...sentFor([NEW[4]], 500), ...sentFor(NEW, 1000)] }), PATIENT);
    expect(out).toMatchObject({ ok: true, taken: 12, submitted: 12, stuck: [], leftover: [], settled: { left: 0, maybe: 0 } });
  });

  it("are named as not sent when exactly so many are missing: a run before was cancelled while it waited for them", async () => {
    const out = await runRf123Submit(siteWith({ working: OLD }).page, want({ due: 14 }), PATIENT);
    expect(out).toMatchObject({ ok: true, submitted: 12, leftover: [], settled: { left: 0, maybe: 2 } });
    expect(out.stuck.map((f) => [f.name, f.away, f.unsuccessful])).toEqual(OLD.map((f) => [f.name, true, "queue"]));
  });
});

describe("after a run that was cut off while it waited for old files (the user's second run)", () => {
  it("they are looked for once: named, and not awaited in Draft", async () => {
    const { page, site, calls } = siteWith({ working: OLD }, []);
    const out = await runRf123Submit(page, want({ sent: sentFor(OLD, 500), due: 2 }), PATIENT);
    expect(out).toMatchObject({ ok: true, submitted: 0, leftover: [], settled: { left: 0, maybe: 2 } });
    expect([names(out.stuck), site.terms, count(calls, "pressFtp")]).toEqual([names(OLD), 0, 1]);
    expect(count(calls, "open")).toBeLessThan(6);
  });
});

describe("a page that does not answer (live, 2026-12-30: “Runtime.evaluate timed out after 60000 ms” after 48 of 48 were sent)", () => {
  const HANGS = "Runtime.evaluate timed out after 60000 ms";
  /** Reading the page throws `times` times once `from(site)` is true. */
  function hanging(times: number, from: (site: ReturnType<typeof siteWith>["site"]) => boolean, words = HANGS) {
    const local = siteWith({}), read = local.page.read;
    let left = times;
    local.page.read = async () => { if (left > 0 && from(local.site)) { left -= 1; throw new Error(words); } return read(); };
    return local;
  }

  it("once, while the files are awaited: Draft is loaded again", async () => {
    expect(await runRf123Submit(hanging(1, (site) => site.terms > 0).page, want(), PATIENT)).toMatchObject({ ok: true, submitted: 12, stuck: [] });
  });

  it("once, while it counts what was sent: nothing is submitted twice", async () => {
    const { page, site } = hanging(1, (s) => s.submits.length > 0 && s.draft.length === 0);
    expect(await runRf123Submit(page, want(), PATIENT)).toMatchObject({ ok: true, submitted: 12, stuck: [] });
    expect(site.submits.map((s) => s.length)).toEqual([12]);
  });

  it("at a later look into the list: what was ready is sent", async () => {
    const { page } = localRf123({ ftp: NEW }, { inWork: { names: [NEW[0].name], looks: 999, then: "draft" } }), vectors = page.vectors;
    let times = 0;
    page.vectors = async () => { times += 1; if (times > 1) throw new Error(HANGS); return vectors(); };
    expect(await runRf123Submit(page, want(), FAST)).toMatchObject({ ok: true, submitted: 11 });
    expect(times).toBeGreaterThan(1);
  });

  it("for ever, or closed: the run ends and says so", async () => {
    expect(await runRf123Submit(hanging(999, () => true).page, want(), FAST)).toMatchObject({ ok: false, code: "page", reason: expect.stringContaining(HANGS) });
    expect(await runRf123Submit(hanging(1, () => true, "browser debugging socket closed").page, want(), FAST)).toMatchObject({ ok: false, code: "browser" });
  });
});

describe("files of this upload", () => {
  it("that 123RF still works on are awaited as before", async () => {
    const { page, site } = localRf123({ ftp: NEW }, { inWork: { names: [NEW[0].name, NEW[7].name], looks: 1, then: "draft" } });
    site.refused.push(...OLD);
    expect(await runRf123Submit(page, want(), { ...FAST, draftMs: 20_000 })).toMatchObject({ ok: true, submitted: 12, stuck: [], leftover: [{ name: OLD[0].name }, { name: OLD[1].name }] });
    expect(site.submits.map((s) => s.length)).toEqual([10, 2]);
  });

  it("cannot be told from old ones before the first submit: all are awaited", async () => {
    const out = await runRf123Submit(siteWith({ working: OLD }).page, want({ since: null, due: null }), FAST);
    expect(out).toMatchObject({ ok: true, submitted: 12, leftover: [] });
    expect(names(out.stuck)).toEqual(names(OLD));
  });
});
