// @vitest-environment happy-dom
// What only the person can do in an Adobe run (2026-12-23, user: "popup login for user on win for manual pass this
// steps. give a limit about 30 min"): the sign-in and the human check. The run waits half an hour, brings its window to
// the front, says until when it waits — and takes it for done when the person finished the submit by hand.
import { afterEach, describe, expect, it, vi } from "vitest";
import { runAdobeSubmit } from "../tools/bridge/adobeweb/flow.mjs";
import type { AdobePage } from "../tools/bridge/adobeweb/page.mjs";
import { handleAdobeWeb } from "../tools/bridge/adobeweb/routes.mjs";
import { createAdobeRuns } from "../tools/bridge/adobeweb/run.mjs";
import { DEFAULTS } from "../tools/bridge/adobeweb/waits.mjs";
import { fakeFile } from "./fixtures/adobeweb/fakestate.mjs";
import { FAST, localSite } from "./fixtures/adobeweb/localpage";

const WANT = { category: "10432", ai: "yes" as const };
const HALF_HOUR = 30 * 60_000;
afterEach(() => { document.body.innerHTML = ""; });

/** The page, with `act` done by the person once the robot has seen the human check three times. */
function withPerson(page: AdobePage, act: () => Promise<void> | void): AdobePage {
  let looks = 0;
  return { ...page, dialog: async () => {
    const d = await page.dialog();
    if (d?.step === "human") { looks += 1; if (looks === 3) { await act(); return page.dialog(); } }
    return d;
  } };
}

describe("waiting for the person", () => {
  it("waits half an hour for the sign-in and for the human check", () => {
    expect([DEFAULTS.loginMs, DEFAULTS.humanMs]).toEqual([HALF_HOUR, HALF_HOUR]);
  });

  it("counts the files as sent when the person also pressed the last Submit", async () => {
    const { page, site, client } = localSite([fakeFile(1), fakeFile(2)], { captcha: true });
    const out = await runAdobeSubmit(withPerson(page, async () => {
      client.answerHuman();
      const all = document.querySelector<HTMLInputElement>(".fake-all")!;
      all.checked = true;
      all.dispatchEvent(new Event("change", { bubbles: true }));
      document.querySelector<HTMLButtonElement>('[data-t="send-moderation-button"]')!.click();
      await vi.waitFor(() => { expect(client.state.dialog).toBeNull(); });
    }), WANT, FAST);
    expect(out).toMatchObject({ ok: true, submitted: 2, inNew: 0, stuck: [] });
    expect(site.submits).toHaveLength(1); // not sent a second time
  });

  it("says that nothing was sent when the person closed the check instead", async () => {
    const { page, site } = localSite([fakeFile(1)], { captcha: true });
    const out = await runAdobeSubmit(withPerson(page, () => { document.querySelector<HTMLElement>('[data-t="captcha-close-button"]')!.click(); }), WANT, FAST);
    expect(out).toMatchObject({ ok: false, code: "human", submitted: 0, reason: expect.stringMatching(/closed.*not sent/) });
    expect(site.submits).toEqual([]);
  });

  it("brings its window to the front once per wait, and says until when it waits", async () => {
    let now = 1_000_000;
    const { page, client } = localSite([fakeFile(1)], { captcha: true, signedOutLoads: 1 });
    const front = vi.fn(async () => undefined);
    const until: Array<[string, number | null]> = [];
    const watched = withPerson(page, () => { now += 5000; client.answerHuman(); });
    const runs = createAdobeRuns({
      open: async () => ({ ok: true, close: vi.fn(), front, page: { ...watched, read: async () => {
        const live = runs.look("")?.progress as { phase: string; waitUntil: number | null } | null;
        if (live !== null && live !== undefined && until.at(-1)?.[0] !== live.phase) until.push([live.phase, live.waitUntil]);
        if (live?.phase === "sign-in") await client.open(1); // the person signed in
        return page.read();
      } } }),
      timing: { ...FAST, loginMs: 700, humanMs: 800 }, now: () => now,
    });
    const run = runs.start(WANT);
    if (!run.ok) throw new Error("not started");
    const human: Array<number | null> = [];
    const spy = setInterval(() => { const p = runs.look("")?.progress as { phase: string; waitUntil: number | null } | null; if (p?.phase === "human") human.push(p.waitUntil); }, 0);
    expect(await run.finished).toMatchObject({ ok: true, submitted: 1 });
    clearInterval(spy);
    expect(until.find(([phase]) => phase === "sign-in")).toEqual(["sign-in", 1_000_700]);
    expect(until.find(([phase]) => phase === "loading")).toEqual(["loading", null]);
    expect(new Set(human)).toEqual(new Set([1_000_800]));
    expect(front).toHaveBeenCalledTimes(2); // once for the sign-in, once for the check
  });

  it("shows the window again when the app asks for it", async () => {
    const front = vi.fn(async () => undefined);
    const runs = createAdobeRuns({ open: async () => ({ ok: true, page: localSite([]).page, close: vi.fn(), front }), timing: FAST });
    expect(await runs.front()).toBe(false); // there is no window yet
    const run = runs.start(WANT);
    if (!run.ok) throw new Error("not started");
    await run.finished;
    expect(await runs.front()).toBe(true);
    expect(front).toHaveBeenCalledTimes(1);
  });

  it("has a route for it", async () => {
    const said: unknown[] = [];
    await handleAdobeWeb({ method: "POST" } as never, {} as never, "/adobe-web/show", { readBody: async () => "{}", json: (_res: unknown, status: number, body: unknown) => { said.push([status, body]); } } as never);
    expect(said).toEqual([[200, { ok: true, shown: false }]]);
  });
});
