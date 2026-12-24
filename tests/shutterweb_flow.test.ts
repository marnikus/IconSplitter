// @vitest-environment happy-dom
// "Submit the files I uploaded" on Shutterstock, start to end, on the stand-in page with
// the real in-page steps: all files of a page are selected, get the category at once and are
// sent; what still misses its texts gets them from the open list, or stays with the reason.

import { afterEach, describe, expect, it, vi } from "vitest";
import { runShutterSubmit, type ShutterProgress, type ShutterWant } from "../tools/bridge/shutterweb/flow.mjs";
import { fakeUpload, fakeUploads, textsFor, type FakeUpload } from "./fixtures/shutterweb/fakestate.mjs";
import { FAST, localShutter } from "./fixtures/shutterweb/localpage";

const want = (files: FakeUpload[], patch: Partial<ShutterWant> = {}): ShutterWant => ({ category: "Objects", files: textsFor(files), ...patch });
const names = (files: FakeUpload[]) => files.map((f) => f.name);
const WORDS = ["icon", "vector", "line", "web", "sign", "symbol", "design"];

afterEach(() => { document.body.innerHTML = ""; });

describe("select all, category, Submit (user, 2026-12-23)", () => {
  const complete = (n: number): Partial<FakeUpload> => ({ description: `Five words of file number ${n}`, keywords: WORDS });
  const none: ShutterWant = { category: "Objects", files: [] };

  it("needs no folder: one category for all files at once, one Save, one Submit", async () => {
    const files = fakeUploads(5, complete);
    const { page, site, calls } = localShutter(files);
    const phases: string[] = [];
    const out = await runShutterSubmit(page, none, { ...FAST, onProgress: (p: ShutterProgress) => { if (phases.at(-1) !== p.phase) phases.push(p.phase); } });
    expect(out).toMatchObject({ ok: true, submitted: 5, filled: 5, submits: 1, stuck: [], inNew: 0 });
    expect(phases.filter((p) => p !== "loading")).toEqual(["category", "choosing", "submitting", "verifying"]);
    for (const step of ["openChoices", "pressSave", "pressSubmit"]) expect(calls.filter((c) => c === step)).toHaveLength(1);
    expect(site.submits[0].map((f) => [f.category, f.description])).toEqual(files.map((f) => ["Objects", f.description]));
  });

  it("does not look at an empty tab twice: the count after the last Submit was a fresh load already", async () => {
    const files = fakeUploads(2, complete);
    const { page } = localShutter(files);
    const open = vi.spyOn(page, "open");
    expect(await runShutterSubmit(page, none, FAST)).toMatchObject({ ok: true, submitted: 2, inNew: 0 });
    expect(open).toHaveBeenCalledTimes(3); // to begin, before Submit, after it
  });

  it("does so page by page, sends a complete file with the category it has, and stops before Submit in a test", async () => {
    const files = fakeUploads(5, (n) => ({ ...complete(n), ...(n === 2 ? { category: "Technology" } : {}) }));
    const { page, site } = localShutter(files, { pageSize: 3 });
    expect(await runShutterSubmit(page, { ...none, stopBeforeSubmit: true }, FAST)).toMatchObject({ ok: true, trial: true, tried: 3, submitted: 0, filled: 2, inNew: 5 });
    expect(site.submits).toEqual([]);
    expect(await runShutterSubmit(page, none, FAST)).toMatchObject({ ok: true, submitted: 5, submits: 2, inNew: 0 });
    expect(site.submits.flat().map((f) => f.category)).toEqual(["Objects", "Technology", "Objects", "Objects", "Objects"]);
  });

  it("sends the others when one misses its keywords, and says what to do about it", async () => {
    const files = fakeUploads(3, (n) => ({ ...complete(n), ...(n === 2 ? { keywords: ["one"] } : {}) }));
    const { page, site } = localShutter(files);
    const out = await runShutterSubmit(page, none, FAST);
    expect(out).toMatchObject({ ok: true, submitted: 2, inNew: 1, stuck: [{ name: files[1].name, reason: expect.stringMatching(/still says “Needs attention”.*title or keywords.*open the folder/s) }] });
    expect(site.files[0]).toMatchObject({ category: "Objects", keywords: ["one"] });
  });

  it("adds the missing texts of a file from the list that is open", async () => {
    const files = fakeUploads(3, (n) => ({ ...complete(n), ...(n === 2 ? { keywords: ["one"] } : {}) }));
    const { page, site } = localShutter(files);
    expect(await runShutterSubmit(page, want(files), FAST)).toMatchObject({ ok: true, submitted: 3, filled: 3, submits: 1, stuck: [] });
    expect(site.submits[0].map((f) => f.keywords.length)).toEqual([7, 9, 7]);
  });
});

describe("“Select page”, not one by one (user, 2026-12-24: 95 files waited, the run stopped at the 15th)", () => {
  const complete = (n: number): Partial<FakeUpload> => ({ description: `Five words of file number ${n}`, keywords: WORDS });
  const none: ShutterWant = { category: "Objects", files: [] };
  const ticks = (calls: string[]) => calls.filter((c) => c === "toggleCard").length;

  /** This stand-in saves its files one after another. */
  const PATIENT = { ...FAST, savedMs: 1_500 };

  it.each([[1, 2], [2, 4]])("ticks 95 files with the page's own button, which shows from file %i on: %i ticks in the whole run", async (barFrom, most) => {
    const { page, site, calls } = localShutter(fakeUploads(95, complete), { barFrom });
    expect(await runShutterSubmit(page, none, PATIENT)).toMatchObject({ ok: true, submitted: 95, filled: 95, submits: 1, stuck: [], inNew: 0 });
    expect(site.notes).toEqual(["Select page", "Select page"]); // for the category, and before Submit
    expect(ticks(calls)).toBe(most);
  });

  it("unticks the few that are not meant", async () => {
    const files = fakeUploads(12, (n) => ({ ...complete(n), ...(n === 7 ? { category: "Technology" } : {}) }));
    const { page, site, calls } = localShutter(files);
    expect(await runShutterSubmit(page, none, PATIENT)).toMatchObject({ ok: true, submitted: 12, filled: 11, submits: 1 });
    expect(site.submits[0][6].category).toBe("Technology");
    expect(ticks(calls)).toBe(3); // one and the one unticked, then one
  });

  it("ticks them one by one when the page does not offer the button", async () => {
    const { page, site } = localShutter(fakeUploads(5, complete), { barFrom: 99 });
    expect(await runShutterSubmit(page, none, FAST)).toMatchObject({ ok: true, submitted: 5 });
    expect(site.notes).toEqual([]);
  });

  it("saves the rest again when a load cut the saving short, instead of giving those files up", async () => {
    const { page, site } = localShutter(fakeUploads(9, complete), { savesAtOnce: 4 });
    expect(await runShutterSubmit(page, none, FAST)).toMatchObject({ ok: true, submitted: 9, filled: 9, submits: 1, stuck: [], inNew: 0 });
    expect(site.submits[0].every((f) => f.category === "Objects")).toBe(true);
  });

  it("knows a new file again when its picture, and with it its number, comes while files are ticked", async () => {
    const { page, site } = localShutter(fakeUploads(6, complete), { latePictures: true });
    expect(await runShutterSubmit(page, none, FAST)).toMatchObject({ ok: true, submitted: 6, filled: 6, submits: 1, stuck: [], inNew: 0 });
    const slow = localShutter(fakeUploads(6, complete), { latePictures: true, barFrom: 99 }); // one by one as well
    expect(await runShutterSubmit(slow.page, none, FAST)).toMatchObject({ ok: true, submitted: 6 });
    expect(site.notes).not.toContain("Delete");
  });

  it("waits for many files as long as more of them are saved, or leave the tab", async () => {
    const files = fakeUploads(8, complete);
    const { page, site } = localShutter(files, { slowSave: 60 });
    const open = vi.spyOn(page, "open");
    expect(await runShutterSubmit(page, none, { ...FAST, savedMs: 300 })).toMatchObject({ ok: true, submitted: 8, filled: 8, stuck: [] });
    expect(open).toHaveBeenCalledTimes(3); // no load in the middle of the saving
    const late = localShutter(fakeUploads(6, complete), { leaving: 1 });
    expect(await runShutterSubmit(late.page, none, { ...FAST, lagTries: 2 })).toMatchObject({ ok: true, submitted: 6, submits: 1, stuck: [], inNew: 0 });
    expect(site.submits).toHaveLength(1);
  });
});

describe("the whole run", () => {
  it.each(["enter", "keypress", "change", "single"] as const)("fills in each file's own texts and sends them (keywords split on: %s)", async (keywords) => {
    const files = fakeUploads(3);
    const { page, site } = localShutter(files, { keywords });
    const phases: string[] = [];
    const out = await runShutterSubmit(page, want(files), { ...FAST, onProgress: (p: ShutterProgress) => { if (phases.at(-1) !== p.phase) phases.push(p.phase); } });
    expect(out).toMatchObject({ ok: true, submitted: 3, filled: 3, submits: 1, unsure: 0, stuck: [], inNew: 0, asked: [] });
    expect(out.steps).toEqual(["signed-in", "opened", "filled", "chosen", "last-ready", "last-sent", "counted"]);
    expect(phases.filter((p) => p !== "loading")).toEqual(["category", "filling", "choosing", "submitting", "verifying"]);
    expect(site.submits.map(names)).toEqual([names(files)]);
    for (const [k, sent] of site.submits[0].entries()) {
      expect(sent).toMatchObject({ description: `A title of five words 00${k + 1}`, category: "Objects", imageType: "illustration", commercial: true, keywords: [...WORDS, `tag00${k + 1}`] });
    }
  });

  it("keeps what is already there and fills in only the rest", async () => {
    const files = [
      fakeUpload(1, { description: "My own words about this icon", keywords: ["accuracy", "black", "businessman", "division", "interface"] }),
      fakeUpload(2, { description: "Ready since I did it", keywords: WORDS, category: "Technology" }),
      fakeUpload(3, { imageType: "photo", commercial: false }),
    ];
    const { page, site } = localShutter(files);
    expect(await runShutterSubmit(page, want(files), FAST)).toMatchObject({ ok: true, submitted: 3, filled: 2 });
    const [first, second, third] = site.submits[0];
    expect(first).toMatchObject({ description: "My own words about this icon", category: "Objects", keywords: ["accuracy", "black", "businessman", "division", "interface", ...WORDS, "tag001"] });
    expect(second).toEqual(files[1]); // it needed nothing: not touched
    expect(third).toMatchObject({ imageType: "illustration", commercial: true });
  });

  it("knows its files by name also when Random batches numbered them, and never puts in more than 50 keywords", async () => {
    const files = [fakeUpload(1, { name: "0007-Icon_number_001_on_white.eps", keywords: ["mine"] })];
    const many = Array.from({ length: 60 }, (_, k) => `word${k}`);
    const { page, site } = localShutter(files);
    expect(await runShutterSubmit(page, { category: "Objects", files: [{ name: "icon_number_001_on_white.eps", description: "Five words for this icon", keywords: many }] }, FAST)).toMatchObject({ ok: true, submitted: 1 });
    expect(site.submits[0][0].keywords).toEqual(["mine", ...many.slice(0, 49)]);
  });

  it("leaves files that stay incomplete: not in the open list, or too few words there; and says why", async () => {
    const files = fakeUploads(5, (n) => (n === 5 ? { description: "Ready but not from here", keywords: WORDS, category: "Objects" } : {}));
    const { page, site } = localShutter(files);
    const texts = textsFor(files.slice(0, 3)).map((f, k) => (k === 0 ? { ...f, description: "Two words" } : k === 1 ? { ...f, keywords: ["a", "b"] } : f));
    const out = await runShutterSubmit(page, { category: "Objects", files: texts }, FAST);
    expect(out).toMatchObject({ ok: true, submitted: 2, inNew: 3 });
    expect(names(site.submits[0])).toEqual([files[2].name, files[4].name]); // the last one was complete
    expect(out.stuck.map((s) => [s.name.slice(12, 15), s.reason])).toEqual([
      ["001", expect.stringMatching(/fewer than 5 words/)], ["002", expect.stringMatching(/it has 2 keywords — Shutterstock wants at least 7/)],
      ["004", expect.stringMatching(/still says “Needs attention”/)],
    ]);
  });

  it("goes page by page, past a page where nothing can go", async () => {
    const files = fakeUploads(11);
    const { page, site } = localShutter(files, { pageSize: 4 });
    const out = await runShutterSubmit(page, { category: "Objects", files: textsFor(files.slice(4)) }, FAST);
    expect(out).toMatchObject({ ok: true, submitted: 7, inNew: 4 });
    expect(out.stuck).toHaveLength(4);
    expect(site.submits.map((s) => s.length)).toEqual([4, 3]);
  });

  it("goes on when the site refuses some keywords, or shows a saved file as ready only after a load", async () => {
    const files = fakeUploads(2);
    const { page, site } = localShutter(files, { badWords: ["symbol"], lazyCards: true });
    expect(await runShutterSubmit(page, want(files), FAST)).toMatchObject({ ok: true, submitted: 2, filled: 2, stuck: [] });
    expect(site.submits[0][0].keywords).toEqual(["icon", "vector", "line", "web", "sign", "design", "tag001"]);
  });

  it("says so when nothing waits", async () => {
    expect(await runShutterSubmit(localShutter([]).page, want(fakeUploads(1)), FAST)).toMatchObject({ ok: true, submitted: 0, submits: 0, stuck: [], inNew: 0 });
  });
});

describe("the test run", () => {
  it("fills in, saves and ticks, but does not press Submit", async () => {
    const files = fakeUploads(6);
    const { page, site, calls } = localShutter(files, { pageSize: 4 });
    const out = await runShutterSubmit(page, want(files, { stopBeforeSubmit: true }), FAST);
    expect(out).toMatchObject({ ok: true, trial: true, tried: 4, submitted: 0, submits: 0, inNew: 6 });
    expect(out.steps).toEqual(["signed-in", "opened", "filled", "chosen", "last-ready"]);
    expect(calls).not.toContain("pressSubmit");
    expect(site.submits).toEqual([]);
    expect(site.files.filter((f) => f.category === "Objects")).toHaveLength(4);
  });
});

describe("what it does not know", () => {
  it("lets the person answer a pop-up, goes on, and keeps its words", async () => {
    const files = fakeUploads(2);
    const { page, site } = localShutter(files, { ask: "Do you confirm that you own these files?" });
    const seen: string[] = [];
    const person = setInterval(() => { document.querySelector<HTMLElement>('[data-testid="ask-yes"]')?.click(); }, 60);
    const out = await runShutterSubmit(page, want(files), { ...FAST, onProgress: (p: ShutterProgress) => { if (p.phase === "human") seen.push(p.name); } });
    clearInterval(person);
    expect(out).toMatchObject({ ok: true, submitted: 2, submits: 1 });
    expect(out.asked).toEqual([{ text: "Do you confirm that you own these files?", buttons: [{ text: "No", handle: "ask-no" }, { text: "Yes", handle: "ask-yes" }] }]);
    expect(out.steps).toContain("human");
    expect(seen.some((text) => text.startsWith("Do you confirm"))).toBe(true);
    expect(site.submits).toHaveLength(1);
  });

  it("stops when nobody answers, and calls nothing sent", async () => {
    const files = fakeUploads(1);
    const { page, site } = localShutter(files, { ask: "Sure?" });
    const out = await runShutterSubmit(page, want(files), { ...FAST, humanMs: 80 });
    expect(out).toMatchObject({ ok: false, code: "human", submitted: 0, unsure: 1, inNew: null });
    expect(site.submits).toEqual([]);
  });

  it("names the files that came back and what the page said, and does not send them twice", async () => {
    const files = fakeUploads(3);
    const { page, site } = localShutter(files, { refuse: [files[1].name], notice: "Similar content" });
    const out = await runShutterSubmit(page, want(files), FAST);
    expect(out).toMatchObject({ ok: true, submitted: 2, submits: 1, inNew: 1 });
    expect(out.stuck).toEqual([{ id: files[1].id, name: files[1].name, reason: "Shutterstock did not take it when it was submitted: Similar content" }]);
    expect(site.submits).toHaveLength(1);
  });
});

describe("the stops", () => {
  it("waits for the sign-in, and finds the tab from the home page after it", async () => {
    const files = fakeUploads(1);
    const { page } = localShutter(files, { signedOutLoads: 1, homeLoads: 3 });
    const phases = new Set<string>();
    const person = setTimeout(() => { void page.open(); }, 90); // signed in: the site shows its home page
    const out = await runShutterSubmit(page, want(files), { ...FAST, onProgress: (p: ShutterProgress) => phases.add(p.phase) });
    clearTimeout(person);
    expect(out).toMatchObject({ ok: true, submitted: 1 });
    expect(phases.has("sign-in")).toBe(true);
  });

  it("does not call the person while the page is only slow to appear", async () => {
    const files = fakeUploads(1);
    const { page } = localShutter(files, { homeLoads: 1 });
    const phases = new Set<string>();
    expect(await runShutterSubmit(page, want(files), { ...FAST, arriveMs: 500, onProgress: (p: ShutterProgress) => phases.add(p.phase) })).toMatchObject({ ok: true, submitted: 1 });
    expect(phases.has("sign-in")).toBe(false);
  });

  it.each([
    ["the page is in another language", { lang: "de" }, "language", /choose English/],
    ["the category list does not open", { deadList: true }, "page", /list of categories did not open/],
    ["the keyword field takes nothing", { keywords: "never" as const }, "page", /first 3 files could not be filled in — it has 0 keywords/],
    ["nothing can be saved", { deadSave: true }, "page", /first 3 files could not be filled in — Shutterstock still says “Needs attention”/],
    ["Submit is dead", { deadSubmit: true }, "page", /Submit button cannot be pressed/],
  ])("stops when %s", async (_what, flags, code, reason) => {
    const files = fakeUploads(5);
    const { page, site } = localShutter(files, flags);
    expect(await runShutterSubmit(page, want(files), FAST)).toMatchObject({ ok: false, code, reason: expect.stringMatching(reason), submitted: 0 });
    expect(site.submits).toEqual([]);
  });

  it("names Shutterstock's own categories when the chosen one is gone", async () => {
    const files = fakeUploads(1);
    const out = await runShutterSubmit(localShutter(files).page, want(files, { category: "Robots" }), FAST);
    expect(out).toMatchObject({ ok: false, code: "page", reason: expect.stringMatching(/no category “Robots”. It offers: Abstract, Animals\/Wildlife/) });
  });

  it("leaves a file that keeps “Needs attention” and sends the others", async () => {
    const files = fakeUploads(4);
    const { page } = localShutter(files, { neverReady: [files[1].name] });
    const out = await runShutterSubmit(page, want(files), FAST);
    expect(out).toMatchObject({ ok: true, submitted: 3, stuck: [{ name: files[1].name, reason: expect.stringMatching(/Needs attention/) }] });
  });

  it("stops on Cancel before the next press", async () => {
    const files = fakeUploads(5);
    const { page, site } = localShutter(files);
    const stop = new AbortController();
    const out = await runShutterSubmit(page, want(files), { ...FAST, signal: stop.signal, onProgress: (p: ShutterProgress) => { if (p.filled === 2) stop.abort(); } });
    expect(out).toMatchObject({ ok: false, code: "cancelled", submitted: 0, filled: 2 });
    expect(site.submits).toEqual([]);
  });
});
