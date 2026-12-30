// @vitest-environment happy-dom
// The helper's 123RF run: what a request may ask for, where the sign-in is kept, one run
// at a time, and the window in front when the person is needed.

import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rf123Headed, rf123ProfileDir } from "../tools/bridge/rf123web/browser.mjs";
import { parseStart } from "../tools/bridge/rf123web/routes.mjs";
import { createRf123Runs } from "../tools/bridge/rf123web/run.mjs";
import { STOCK_PAGES } from "../tools/bridge/stocklogin.mjs";
import { fakeFiles, sentFor } from "./fixtures/rf123web/fakestate.mjs";
import { FAST, localRf123 } from "./fixtures/rf123web/localpage";

const FILES = fakeFiles(1);
const WANT = { sent: sentFor(FILES) };
afterEach(() => { document.body.innerHTML = ""; });

describe("createRf123Runs", () => {
  it("runs once at a time and keeps the result to be read later", async () => {
    const { page } = localRf123({ ftp: FILES });
    const runs = createRf123Runs({ open: async () => ({ ok: true, page, close: vi.fn() }), timing: FAST });
    const first = runs.start(WANT);
    if (!first.ok) throw new Error("not started");
    expect(runs.start(WANT)).toMatchObject({ ok: false, code: "busy", runId: first.runId, reason: expect.stringMatching(/123RF run is already working/) });
    await first.finished;
    expect(runs.look(first.runId)).toMatchObject({ job: "123rf", state: "ended", result: { ok: true, taken: 1, submitted: 1, trial: false } });
    expect(runs.holds()).toBe(true); // the helper keeps the result before it restarts
  });

  it("brings the window forward and says until when it waits, once something is asked", async () => {
    const { page } = localRf123({ draft: FILES }, { ask: "Sure?" });
    const front = vi.fn(async () => null);
    const runs = createRf123Runs({ open: async () => ({ ok: true, page, close: vi.fn(), front }), timing: { ...FAST, humanMs: 5000 }, now: () => 1000 });
    const run = runs.start({ sent: [] });
    if (!run.ok) throw new Error("not started");
    await vi.waitFor(() => expect(runs.look(run.runId)?.progress?.phase).toBe("human"), { timeout: 3000 });
    expect(front).toHaveBeenCalledTimes(1);
    expect(runs.look(run.runId)?.progress?.waitUntil).toBe(6000);
    document.querySelector<HTMLElement>('[data-testid="ask-yes"]')!.click();
    expect(await run.finished).toMatchObject({ ok: true, submitted: 1 });
  });

  it("ends with the reason when the browser cannot open", async () => {
    const runs = createRf123Runs({ open: async () => ({ ok: false, code: "browser", reason: "no Chrome here" }), timing: FAST });
    const run = runs.start({ ...WANT, stopBeforeSubmit: true });
    if (!run.ok) throw new Error("not started");
    expect(await run.finished).toEqual({ ok: false, code: "browser", reason: "no Chrome here", submitted: 0, taken: 0, submits: 0, tried: null, unsure: 0, stuck: [], steps: [], inNew: null, asked: [], trial: true });
  });
});

describe("the request", () => {
  it("takes the files of the upload history, which may be none", () => {
    expect(parseStart(JSON.stringify(WANT))).toEqual({ ok: true, want: { ...WANT, due: null, maybe: 0, since: null, stopBeforeSubmit: false } });
    expect(parseStart(JSON.stringify({ sent: [], stopBeforeSubmit: true }))).toEqual({ ok: true, want: { sent: [], due: null, maybe: 0, since: null, stopBeforeSubmit: true } });
  });

  it("takes the time of the last upload the submit before knew", () => {
    const since = (raw: unknown) => { const got = parseStart(JSON.stringify({ sent: [], since: raw })); return got.ok ? got.want.since : "refused"; };
    expect([since(1798625161615), since(0), since("x"), since(null), since(undefined)]).toEqual([1798625161615, 0, null, null, null]);
  });

  it("takes how many of them are not submitted yet; anything but a whole number is not known", () => {
    const due = (raw: unknown, maybe?: unknown) => { const got = parseStart(JSON.stringify({ sent: [], due: raw, maybe })); return got.ok ? [got.want.due, got.want.maybe] : null; };
    expect([due(14, 2), due(0), due(-1), due(1.5), due("14"), due(null, "x")]).toEqual([[14, 2], [0, 0], [null, 0], [null, 0], [null, 0], [null, 0]]);
  });

  it.each([
    ["no JSON", "{", /not a JSON object/], ["no list", "{}", /list of the uploaded files is missing/],
    ["a file without a name", JSON.stringify({ sent: [{ name: "", at: 1 }] }), /no name or no time/],
    ["a file without a time", JSON.stringify({ sent: [{ name: "a.eps", at: "today" }] }), /no name or no time/],
  ])("refuses %s", (_what, text, reason) => {
    expect(parseStart(text)).toEqual({ ok: false, reason: expect.stringMatching(reason) });
  });
});

describe("the browser window", () => {
  it("keeps the sign-in in Getty's profile, as every stock does", () => {
    expect(rf123ProfileDir({ GETTY_WEB_HEADED: "1", GETTY_WEB_PROFILE: path.resolve("getty") })).toBe(path.resolve("getty"));
    expect(rf123ProfileDir({ RF123_WEB_PROFILE: path.resolve("own"), GETTY_WEB_HEADED: "1", GETTY_WEB_PROFILE: path.resolve("getty") })).toBe(path.resolve("own"));
    expect(rf123ProfileDir({})).toMatch(/123rf-profile$/);
    expect(rf123Headed({})).toBe(true);
  });

  it("is one of the pages of stock_login.bat", () => {
    expect(STOCK_PAGES.filter((page: string) => page.startsWith("https://www.123rf.com/"))).toHaveLength(1);
  });
});
