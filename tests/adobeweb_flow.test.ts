// @vitest-environment happy-dom
// "Submit everything in tab New", start to end, on the stand-in Adobe page with
// the real in-page steps: rounds of 100, titles, late answers, both pop-ups,
// the human check, Adobe's warnings, refusals, sign-in and Cancel.

import { afterEach, describe, expect, it } from "vitest";
import { runAdobeSubmit, type AdobeProgress, type AdobeWant } from "../tools/bridge/adobeweb/flow.mjs";
import { fakeFile, fakeFiles } from "./fixtures/adobeweb/fakestate.mjs";
import { FAST, localSite } from "./fixtures/adobeweb/localpage";

const WANT: AdobeWant = { category: "10432", ai: "yes" };
const LONG = Array.from({ length: 50 }, (_, i) => `title${i}`).join(" ");

afterEach(() => { document.body.innerHTML = ""; });

describe("the whole run", () => {
  it("sends one ready-made file through every step", async () => {
    const { page, site } = localSite([fakeFile(1)]);
    const phases: string[] = [];
    const out = await runAdobeSubmit(page, WANT, { ...FAST, onProgress: (p) => { if (phases.at(-1) !== p.phase) phases.push(p.phase); } });
    expect(out).toMatchObject({ ok: true, submitted: 1, stuck: [], unsure: 0 });
    expect(site.submits).toHaveLength(1);
    expect(site.submits[0][0]).toMatchObject({ category: "10432", releases: "no", ai: true });
    expect(phases).toEqual(["loading", "answers", "saving", "submitting", "terms", "confirming", "verifying", "loading"]);
  });

  it("sends 230 files in rounds of at most 100", async () => {
    const { page, site } = localSite(fakeFiles(230));
    const out = await runAdobeSubmit(page, WANT, FAST);
    expect(out).toMatchObject({ ok: true, submitted: 230, submits: 3 });
    expect(site.submits.map((s) => s.length)).toEqual([100, 100, 30]);
    expect(site.submits.flat().every((f) => f.category === "10432" && f.releases === "no" && f.ai)).toBe(true);
    expect(site.files).toEqual([]);
  }, 60_000);

  it("shortens only the titles that are too long, each file its own", async () => {
    const { page, site } = localSite([fakeFile(1), fakeFile(2, { title: LONG }), fakeFile(3), fakeFile(4, { title: `Second ${LONG}` })]);
    const out = await runAdobeSubmit(page, WANT, FAST);
    expect(out).toMatchObject({ ok: true, submitted: 4, shortened: 2, stuck: [] });
    const titles = new Map(site.submits.flat().map((f) => [f.name.slice(0, 4), f.title]));
    expect(titles.get("0001")).toBe("Simple line icon number 1");
    expect(titles.get("0003")).toBe("Simple line icon number 3");
    expect(LONG.startsWith(titles.get("0002")!)).toBe(true);
    expect(titles.get("0002")!.length).toBeLessThanOrEqual(200);
    expect(titles.get("0004")).toMatch(/^Second title0 /);
  });

  it("wins against Adobe's automatic category that arrives late", async () => {
    const { page, site } = localSite([fakeFile(1), fakeFile(2)], { autoCategoryMs: 15 });
    expect(await runAdobeSubmit(page, WANT, FAST)).toMatchObject({ ok: true, submitted: 2 });
    expect(site.submits.flat().map((f) => f.category)).toEqual(["10432", "10432"]);
  });

  it("leaves files it cannot repair, names each with the reason, and sends the rest", async () => {
    const { page, site } = localSite([
      fakeFile(1, { keywords: 2 }), fakeFile(2), fakeFile(3, { title: "" }), fakeFile(4, { broken: true }), fakeFile(5, { included: false }), fakeFile(6, { failSave: true }),
    ]);
    const out = await runAdobeSubmit(page, WANT, FAST);
    expect(out).toMatchObject({ ok: true, submitted: 1 });
    expect(site.submits.flat().map((f) => f.name)).toEqual(["0002-icon_01_v1.eps"]);
    const why = Object.fromEntries(out.stuck.map((s) => [s.id.slice(-1), s.reason]));
    expect(why["1"]).toMatch(/2 keywords/);
    expect(why["3"]).toMatch(/no title/);
    expect(why["4"]).toMatch(/unusable/);
    expect(why["5"]).toMatch(/switched off/);
    expect(why["6"]).toMatch(/could not save/);
    expect(out.stuck.find((s) => s.id.endsWith("1"))!.name).toBe("0001-icon_01_v1.eps");
    expect(site.files).toHaveLength(5);
  });

  it("goes past a page full of files that cannot be sent", async () => {
    const { page, site } = localSite(fakeFiles(105, (n) => (n <= 100 ? { keywords: 1 } : {})));
    const out = await runAdobeSubmit(page, WANT, { ...FAST, tileMs: 20 });
    expect(out).toMatchObject({ ok: true, submitted: 5 });
    expect(out.stuck).toHaveLength(100);
    expect(site.submits.map((s) => s.length)).toEqual([5]);
  }, 60_000);

  it("says so when tab New is empty", async () => {
    const { page } = localSite([]);
    expect(await runAdobeSubmit(page, WANT, FAST)).toMatchObject({ ok: true, submitted: 0, submits: 0, stuck: [] });
  });

  it("leaves the AI box as it is when asked to", async () => {
    const { page, site } = localSite([fakeFile(1, { ai: true }), fakeFile(2)]);
    expect(await runAdobeSubmit(page, { ...WANT, ai: "keep" }, FAST)).toMatchObject({ ok: true, submitted: 2 });
    expect(site.submits.flat().map((f) => f.ai)).toEqual([true, false]);
  });

  it("unticks the AI box for files that were not made with AI", async () => {
    const { page, site } = localSite([fakeFile(1, { ai: true }), fakeFile(2)]);
    expect(await runAdobeSubmit(page, { ...WANT, ai: "no" }, FAST)).toMatchObject({ ok: true, submitted: 2 });
    expect(site.submits.flat().map((f) => f.ai)).toEqual([false, false]);
  });
});

describe("stopping before anything is sent", () => {
  it("does every step but the last press when asked to", async () => {
    const { page, site, client } = localSite(fakeFiles(3));
    const out = await runAdobeSubmit(page, { ...WANT, stopBeforeSubmit: true }, FAST);
    expect(out).toMatchObject({ ok: true, submitted: 0, tried: 3 });
    expect(site.submits).toEqual([]);
    expect(client.state.dialog).toBeNull();
    expect(site.files.every((f) => f.category === "10432")).toBe(true); // the answers are saved on Adobe
  });

  it("stops at Adobe's warning about undeclared AI images", async () => {
    const { page, site } = localSite([fakeFile(1, { looksAi: true }), fakeFile(2)]);
    const out = await runAdobeSubmit(page, { ...WANT, ai: "no" }, FAST);
    expect(out).toMatchObject({ ok: false, code: "ai-warning", submitted: 0 });
    expect(site.submits).toEqual([]);
  });

  it("waits at the human check, never answers it, and says so when nobody does", async () => {
    const { page, site } = localSite([fakeFile(1)], { captcha: true });
    const phases: string[] = [];
    const out = await runAdobeSubmit(page, WANT, { ...FAST, humanMs: 60, onProgress: (p) => { phases.push(p.phase); } });
    expect(out).toMatchObject({ ok: false, code: "human", submitted: 0 });
    expect(phases).toContain("human");
    expect(site.flags.answeredCaptcha).toBeUndefined();
    expect(site.submits).toEqual([]);
  });

  it("goes on by itself once the person answered the human check", async () => {
    const { page, site, client } = localSite([fakeFile(1)], { captcha: true });
    let looks = 0;
    const out = await runAdobeSubmit({
      ...page, dialog: async () => { const d = await page.dialog(); if (d?.step === "human") { looks += 1; if (looks === 5) client.answerHuman(); } return d; },
    }, WANT, FAST);
    expect(out).toMatchObject({ ok: true, submitted: 1 });
    expect(looks).toBe(5);
    expect(site.flags.answeredCaptcha).toBeUndefined(); // Verify was never pressed by the robot
  });

  it("stops when Adobe keeps its Submit button off", async () => {
    const { page } = localSite([fakeFile(1)], { canSubmit: false });
    expect(await runAdobeSubmit(page, WANT, { ...FAST, loadMs: 50 })).toMatchObject({ ok: false, code: "not-allowed", submitted: 0 });
  });

  it("stops at once on Cancel, also right before the last Submit", async () => {
    const { page, site } = localSite([fakeFile(1)]);
    const stop = new AbortController();
    const watched = { ...page, dialog: async () => { const d = await page.dialog(); if (d?.step === "review" && d.on === 1) stop.abort(); return d; } };
    expect(await runAdobeSubmit(watched, WANT, { ...FAST, signal: stop.signal })).toMatchObject({ ok: false, code: "cancelled", submitted: 0, unsure: 0 });
    expect(site.submits).toEqual([]);
  });
});

describe("what Adobe refuses", () => {
  it("leaves out files that miss a model release and names them", async () => {
    const { page, site } = localSite([fakeFile(1, { face: true }), fakeFile(2)]);
    const out = await runAdobeSubmit(page, WANT, FAST);
    expect(out).toMatchObject({ ok: true, submitted: 1 });
    expect(out.stuck).toEqual([{ id: "7000000001", name: "0001-icon_01_v1.eps", reason: expect.stringMatching(/model release/) }]);
    expect(site.submits).toHaveLength(1);
  });

  it("does not send a refused file a second time", async () => {
    const { page, site } = localSite([fakeFile(1, { refuse: true }), fakeFile(2), fakeFile(3)]);
    const out = await runAdobeSubmit(page, WANT, FAST);
    expect(out).toMatchObject({ ok: true, submitted: 2 });
    expect(out.stuck).toEqual([{ id: "7000000001", name: "0001-icon_01_v1.eps", reason: expect.stringMatching(/did not take it/) }]);
    expect(site.submits).toHaveLength(1);
  });

  it("tells when files were handed over but the page went away before they were counted", async () => {
    const { page } = localSite([fakeFile(1), fakeFile(2)]);
    let sent = false;
    const out = await runAdobeSubmit({
      ...page,
      sendFinal: async (n) => { sent = true; return page.sendFinal(n); },
      read: async () => { if (sent) throw new Error("browser debugging socket closed"); return page.read(); },
    }, WANT, FAST);
    expect(out).toMatchObject({ ok: false, code: "browser", submitted: 0, unsure: 2 });
  });
});

describe("signing in", () => {
  it("opens the sign-in once and waits for the person", async () => {
    const { page, site, calls } = localSite([fakeFile(1)], { signedOutLoads: 1 });
    const seen: AdobeProgress[] = [];
    let pressed = 0;
    let reads = 0;
    // The person signs in after a while: Adobe then shows the tab.
    const out = await runAdobeSubmit({
      ...page, pressSignIn: async () => { pressed += 1; return page.pressSignIn(); },
      read: async () => { const r = await page.read(); reads += 1; if (reads === 8) await page.open(1); return r; },
    }, WANT, { ...FAST, onProgress: (p) => { seen.push(p); } });
    expect(out).toMatchObject({ ok: true, submitted: 1 });
    expect(pressed).toBe(1);
    expect(site.flags.signInPressed).toBe(true);
    expect(seen.some((p) => p.phase === "sign-in")).toBe(true);
    expect(calls[0]).toBe("open 1");
  });

  it("never touches the page while the person types on the sign-in site", async () => {
    const { page, calls } = localSite([fakeFile(1)], { signedOutLoads: 99 });
    const out = await runAdobeSubmit({
      ...page, read: async () => ({ ...(await page.read())!, onAdobe: false, signIn: false, path: "/en_US/index.html" }),
    }, WANT, { ...FAST, loginMs: 120 });
    expect(out).toMatchObject({ ok: false, code: "auth" });
    expect(calls).toEqual(["open 1"]);
  });
});
