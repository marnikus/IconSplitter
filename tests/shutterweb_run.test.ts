// @vitest-environment happy-dom
// The helper's Shutterstock run: what a request may ask for, where the sign-in is kept,
// one run at a time, and the window in front when the person is needed.

import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { shutterHeaded, shutterProfileDir } from "../tools/bridge/shutterweb/browser.mjs";
import { parseStart } from "../tools/bridge/shutterweb/routes.mjs";
import { createShutterRuns } from "../tools/bridge/shutterweb/run.mjs";
import { stockOrigin } from "../tools/bridge/webdriver/stockwindow.mjs";
import { fakeUploads, textsFor } from "./fixtures/shutterweb/fakestate.mjs";
import { FAST, localShutter } from "./fixtures/shutterweb/localpage";

const FILES = fakeUploads(1);
const WANT = { category: "Objects", files: textsFor(FILES) };
afterEach(() => { document.body.innerHTML = ""; });

describe("createShutterRuns", () => {
  it("runs once at a time and keeps the result to be read later", async () => {
    const { page } = localShutter(FILES);
    const runs = createShutterRuns({ open: async () => ({ ok: true, page, close: vi.fn() }), timing: FAST });
    const first = runs.start(WANT);
    if (!first.ok) throw new Error("not started");
    expect(runs.start(WANT)).toMatchObject({ ok: false, code: "busy", runId: first.runId, reason: expect.stringMatching(/Shutterstock run is already working/) });
    await first.finished;
    expect(runs.look(first.runId)).toMatchObject({ job: "shutterstock", state: "ended", result: { ok: true, submitted: 1, trial: false } });
    expect(runs.holds()).toBe(true); // the helper keeps the result before it restarts
  });

  it("brings the window forward and says until when it waits, once something is asked", async () => {
    const { page } = localShutter(FILES, { ask: "Sure?" });
    const front = vi.fn(async () => null);
    const runs = createShutterRuns({ open: async () => ({ ok: true, page, close: vi.fn(), front }), timing: { ...FAST, humanMs: 5000 }, now: () => 1000 });
    const run = runs.start(WANT);
    if (!run.ok) throw new Error("not started");
    await vi.waitFor(() => expect(runs.look(run.runId)?.progress?.phase).toBe("human"), { timeout: 3000 });
    expect(front).toHaveBeenCalledTimes(1);
    expect(runs.look(run.runId)?.progress?.waitUntil).toBe(6000);
    document.querySelector<HTMLElement>('[data-testid="ask-yes"]')!.click();
    expect(await run.finished).toMatchObject({ ok: true, submitted: 1 });
  });

  it("ends with the reason when the browser cannot open", async () => {
    const runs = createShutterRuns({ open: async () => ({ ok: false, code: "browser", reason: "no Chrome here" }), timing: FAST });
    const run = runs.start({ ...WANT, stopBeforeSubmit: true });
    if (!run.ok) throw new Error("not started");
    expect(await run.finished).toEqual({ ok: false, code: "browser", reason: "no Chrome here", submitted: 0, filled: 0, submits: 0, tried: null, unsure: 0, stuck: [], steps: [], inNew: null, asked: [], trial: true });
  });
});

describe("the request", () => {
  const ask = (patch: Record<string, unknown> = {}) => parseStart(JSON.stringify({ ...WANT, ...patch }));

  it("takes a category, and the texts of the open list, which may be empty", () => {
    expect(ask({ files: [] })).toMatchObject({ ok: true, want: { files: [] } });
    expect(ask()).toEqual({ ok: true, want: { ...WANT, stopBeforeSubmit: false, vision: false } });
    expect(ask({ stopBeforeSubmit: true })).toMatchObject({ ok: true, want: { stopBeforeSubmit: true } });
  });

  it.each([
    ["no JSON", "{", /not a JSON object/], ["no category", JSON.stringify({ files: WANT.files }), /no Shutterstock category/],
    ["no list", JSON.stringify({ category: "Objects" }), /list of the texts is missing/],
    ["a file without a title", JSON.stringify({ category: "Objects", files: [{ name: "a.eps", description: " ", keywords: [] }] }), /has no title/],
    ["a description that is too long", JSON.stringify({ category: "Objects", files: [{ name: "a.eps", description: "x".repeat(1025), keywords: [] }] }), /has no title/],
  ])("refuses %s", (_what, text, reason) => {
    expect(parseStart(text)).toEqual({ ok: false, reason: expect.stringMatching(reason) });
  });
});

describe("the browser window", () => {
  it("keeps the sign-in in Getty's profile, as every stock does", () => {
    expect(shutterProfileDir({ GETTY_WEB_HEADED: "1", GETTY_WEB_PROFILE: path.resolve("getty") })).toBe(path.resolve("getty"));
    expect(shutterProfileDir({ SHUTTER_WEB_PROFILE: path.resolve("own"), GETTY_WEB_HEADED: "1", GETTY_WEB_PROFILE: path.resolve("getty") })).toBe(path.resolve("own"));
    expect(shutterProfileDir({})).toMatch(/shutterstock-profile$/);
    expect(shutterHeaded({})).toBe(true);
  });

  it("goes to Shutterstock, or in a test to this machine, never anywhere else", () => {
    expect(stockOrigin("https://evil.example", "https://submit.shutterstock.com")).toBe("https://submit.shutterstock.com");
    expect(stockOrigin("http://127.0.0.1:5000/x", "https://submit.shutterstock.com")).toBe("http://127.0.0.1:5000");
  });
});
