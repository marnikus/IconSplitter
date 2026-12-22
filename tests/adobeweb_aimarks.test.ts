// @vitest-environment happy-dom
// Files made by hand among files made with AI (2026-12-23, user: "some files are
// uploaded without the mark created with AI, as it is done by hand"): each file
// gets its own answer in Adobe's AI box, and that is read again before Submit.

import { afterEach, describe, expect, it } from "vitest";
import { nameKeys, splitNames } from "../tools/bridge/adobeweb/aimarks.mjs";
import { runAdobeSubmit, type AdobeWant } from "../tools/bridge/adobeweb/flow.mjs";
import { parseStart } from "../tools/bridge/adobeweb/routes.mjs";
import { stemKey } from "../src/lib/stockupload/rejectedfiles";
import { realNameOf } from "../src/lib/stockupload/shufflenames";
import { fakeFile, fakeFiles, type FakeFile } from "./fixtures/adobeweb/fakestate.mjs";
import { FAST, localSite } from "./fixtures/adobeweb/localpage";

const want = (...byHand: string[]): AdobeWant => ({ category: "10432", ai: "yes", byHand });
const LONG = Array.from({ length: 50 }, (_, i) => `title${i}`).join(" ");
const file = (n: number, name: string, patch: Partial<FakeFile> = {}) => fakeFile(n, { name, ...patch });
const answers = (files: FakeFile[]) => Object.fromEntries(files.map((f) => [f.name, f.ai]));

afterEach(() => { document.body.innerHTML = ""; });

describe("files made by hand among AI files", () => {
  it("go without the AI box, the others with it", async () => {
    const { page, site } = localSite([file(1, "0003-pear.eps"), file(2, "0001-apple.eps"), file(3, "0002-plum.eps"), file(4, "0004-fig.eps")]);
    const out = await runAdobeSubmit(page, want("apple", "fig"), FAST);
    expect(out).toMatchObject({ ok: true, submitted: 4, stuck: [] });
    expect(answers(site.submits.flat())).toEqual({ "0003-pear.eps": true, "0001-apple.eps": false, "0002-plum.eps": true, "0004-fig.eps": false });
    expect(out.byHand!.map((f) => f.name).sort()).toEqual(["0001-apple.eps", "0004-fig.eps"]);
    expect(site.submits.flat().every((f) => f.category === "10432" && f.releases === "no")).toBe(true);
  });

  it("lose the box an earlier run gave them", async () => {
    const { page, site } = localSite([file(1, "apple.eps", { ai: true }), file(2, "pear.eps", { ai: true }), file(3, "plum.eps", { ai: true })]);
    expect(await runAdobeSubmit(page, want("pear"), FAST)).toMatchObject({ ok: true, submitted: 3 });
    expect(answers(site.submits.flat())).toEqual({ "apple.eps": true, "pear.eps": false, "plum.eps": true });
  });

  it("keep their answer through a title repair and a late automatic category", async () => {
    const { page, site } = localSite([file(1, "apple.eps", { title: LONG }), file(2, "pear.eps"), file(3, "plum.eps", { title: `Second ${LONG}` })], { autoCategoryMs: 15 });
    expect(await runAdobeSubmit(page, want("apple", "pear"), FAST)).toMatchObject({ ok: true, submitted: 3, shortened: 2 });
    expect(answers(site.submits.flat())).toEqual({ "apple.eps": false, "pear.eps": false, "plum.eps": true });
    expect(site.submits.flat().every((f) => f.category === "10432")).toBe(true);
  });

  it("are found on every page of 100", async () => {
    const { page, site } = localSite(fakeFiles(130, (n) => ({ name: `icon-${n}.eps` })));
    const hands = [2, 3, 40, 101, 130].map((n) => `icon-${n}`);
    const out = await runAdobeSubmit(page, want(...hands), FAST);
    expect(out).toMatchObject({ ok: true, submitted: 130 });
    const without = site.submits.flat().filter((f) => !f.ai).map((f) => f.name.replace(".eps", ""));
    expect(without.sort()).toEqual([...hands].sort());
    expect(out.byHand).toHaveLength(5);
  }, 60_000);

  it("may be all files of the tab, or none of them", async () => {
    const all = localSite([file(1, "apple.eps", { ai: true }), file(2, "pear.eps")]);
    const first = await runAdobeSubmit(all.page, want("apple", "pear"), FAST);
    expect(first).toMatchObject({ ok: true, submitted: 2 });
    expect(first.byHand).toHaveLength(2);
    expect(all.site.submits.flat().some((f) => f.ai)).toBe(false);
    const none = localSite([file(1, "apple.eps"), file(2, "pear.eps")]);
    const second = await runAdobeSubmit(none.page, want("other"), FAST);
    expect(second).toMatchObject({ ok: true, submitted: 2, byHand: [] });
    expect(none.site.submits.flat().every((f) => f.ai)).toBe(true);
  });

  it("are known by their name one by one when Adobe’s list of names cannot be read", async () => {
    const { page, site } = localSite([file(1, "apple.eps"), file(2, "pear.eps"), file(3, "plum.eps")], { shortNames: true });
    expect(await runAdobeSubmit(page, want("pear"), FAST)).toMatchObject({ ok: true, submitted: 3 });
    expect(answers(site.submits.flat())).toEqual({ "apple.eps": true, "pear.eps": false, "plum.eps": true });
  });

  it("stop the run before Submit when Adobe does not keep their answer", async () => {
    const { page, site } = localSite([file(1, "apple.eps"), file(2, "pear.eps")], { forgetsAi: true });
    const out = await runAdobeSubmit(page, want("pear"), FAST);
    expect(out).toMatchObject({ ok: false, code: "page", submitted: 0 });
    expect((out as { reason: string }).reason).toMatch(/generative AI box/);
    expect(site.submits).toEqual([]);
  });

  it("are told apart in a test run too, and nothing is sent", async () => {
    const { page, site } = localSite([file(1, "apple.eps"), file(2, "pear.eps")]);
    const out = await runAdobeSubmit(page, { ...want("pear"), stopBeforeSubmit: true }, FAST);
    expect(out).toMatchObject({ ok: true, trial: true, tried: 2, submitted: 0 });
    expect(out.byHand!.map((f) => f.name)).toEqual(["pear.eps"]);
    expect(answers(site.files)).toEqual({ "apple.eps": true, "pear.eps": false });
  });

  it("are named when Adobe itself takes one of them for AI", async () => {
    const { page, site } = localSite([file(1, "apple.eps"), file(2, "pear.eps", { looksAi: true })]);
    const out = await runAdobeSubmit(page, want("pear"), FAST);
    expect(out).toMatchObject({ ok: false, code: "ai-warning", submitted: 0 });
    expect((out as { reason: string }).reason).toMatch(/made by hand/);
    expect(site.submits).toEqual([]);
  });

  it("are not mixed up by a year in front of the name: only the upload rank is dropped", async () => {
    const names = ["2026-calendar.eps", "2027-calendar.eps", "0003-2028-calendar.eps", "0004-2029-calendar.eps"];
    const { page, site } = localSite(names.map((name, i) => file(i + 1, name)));
    expect(await runAdobeSubmit(page, want("2027-calendar", "2028-calendar"), FAST)).toMatchObject({ ok: true, submitted: 4 });
    expect(answers(site.submits.flat())).toEqual({ [names[0]]: true, [names[1]]: false, [names[2]]: false, [names[3]]: true });
  });

  it("do not matter for the other two answers", async () => {
    for (const ai of ["no", "keep"] as const) {
      const { page, site } = localSite([file(1, "apple.eps", { ai: true }), file(2, "pear.eps", { ai: true })]);
      const out = await runAdobeSubmit(page, { ...want("pear"), ai }, FAST);
      expect(out).toMatchObject({ ok: true, submitted: 2, byHand: null });
      expect(site.submits.flat().map((f) => f.ai)).toEqual(ai === "no" ? [false, false] : [true, true]);
    }
  });
});

describe("names", () => {
  it("are compared as the app compares them: with and without rank, no extension, no case", () => {
    for (const name of ["0007-Apple-Core_v1.EPS", "pear.jpg", "0001-0002-x.eps", "no extension", "a.b.svg", "12345-long.eps"]) {
      expect(nameKeys(name)).toEqual([stemKey(name), stemKey(realNameOf(name))]);
    }
    expect(nameKeys("0007-Apple-Core_v1.EPS")).toEqual(["0007-apple-core_v1", "apple-core_v1"]);
  });

  it("are split only behind a file extension", () => {
    expect(splitNames("0001-a.eps, 0002-salt, pepper.eps, c.jpeg")).toEqual(["0001-a.eps", "0002-salt, pepper.eps", "c.jpeg"]);
    expect(splitNames("")).toEqual([]);
  });
});

describe("the request", () => {
  const ask = (byHand: unknown) => parseStart(JSON.stringify({ category: "10432", ai: "yes", byHand }));

  it("may name the files made by hand", () => {
    expect(ask(["apple", "pear"])).toMatchObject({ ok: true, want: { byHand: ["apple", "pear"] } });
    expect(ask(undefined)).toMatchObject({ ok: true, want: { byHand: [] } });
  });

  it("is refused, never shortened, when the names cannot be used", () => {
    for (const bad of ["apple", [1], [""], ["x".repeat(301)], Array.from({ length: 10_001 }, (_, i) => `n${i}`)]) expect(ask(bad)).toMatchObject({ ok: false });
  });
});
