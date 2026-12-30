// @vitest-environment happy-dom
// ⏱ Auto upload to Creative Market (user, 2026-12-30: "add auto upload to the Creative market. It also ask user set the min
// number of icons"): the shop has no review to look at, so it makes products every X hours. What follows what, the
// settings it asks for, and which sheets it may take.

import { beforeEach, describe, expect, it } from "vitest";
import { CREATIVE_ID, type CreativeMade } from "../src/lib/stockupload/creativemarket";
import { draftOf, savedDoc, settingsOf } from "../src/stockupload/autodraft";
import { afterUpload, AUTO_OFF, AUTO_STOCKS, defaultsOf, lookAgain, outsideTimes, parseAuto, resumed, turnedOn, withSettings, type AutoDoc } from "../src/stockupload/automodel";
import { planAutoUpload } from "../src/stockupload/autoplan";
import { autoLine } from "../src/stockupload/autowords";
import { beginCreative, creativeOpen } from "../src/stockupload/creativeopen";
import { putStockFactory, resetStockFactories } from "../src/stockupload/factorystore";
import type { FactoryEnd } from "../src/stockupload/factoryrun";
import { ALL_STOCK_FILTER } from "../src/stockupload/rowlist";
import type { StockUploadApi } from "../src/stockupload/useStockUpload";
import { DEFAULT_STOCK_STATE } from "../src/lib/stockupload/presets";
import { CREATIVE_OPTIONS } from "../src/lib/stockupload/creativemarket";
import { badgesOn, packages, withSvg } from "./helpers/factoryitems";

const HOUR = 3_600_000, MIN = 60_000, NOW = 1_800_000_000_000;
const SET = { ...defaultsOf("creative-market"), factoryId: "f1", minIcons: 6 };
const doc = (patch: Partial<AutoDoc["state"]> = {}, settings = SET): AutoDoc => ({ stock: "creative-market", settings, state: { ...turnedOn(NOW, "creative-market"), ...patch } });
const made = (state: CreativeMade["state"], note = ""): CreativeMade => ({ id: state + note, title: "", state, path: "", note, unknownTags: [], leftTags: [] });
const end = (products: CreativeMade[], patch: Partial<FactoryEnd> = {}, asked = products.length, publish = true): FactoryEnd => ({ files: 0, failed: 0, cancelled: false, reason: null, creative: { publish, asked, products }, ...patch });
const FACTORY = { id: "f1", stockId: CREATIVE_ID, name: "Shop", updatedAt: "", lines: [{ id: "l1", count: 2, filter: { ...ALL_STOCK_FILTER } }] };

beforeEach(() => { localStorage.clear(); resetStockFactories(); });

describe("the circle", () => {
  it("is one of the stocks, once a day at first, and starts with an upload: there is nothing to look at", () => {
    expect(AUTO_STOCKS).toContain("creative-market");
    expect(SET).toMatchObject({ everyH: 24, times: 1 });
    expect(turnedOn(NOW, "creative-market")).toMatchObject({ step: "upload", nextAt: NOW });
    expect(turnedOn(NOW)).toMatchObject({ step: "check" });
  });

  it("makes products, and the next ones X hours later", () => {
    const next = afterUpload(doc({ step: "uploading", fails: 2 }), end([made("published"), made("published")]), NOW);
    expect(next).toMatchObject({ step: "upload", nextAt: NOW + 24 * HOUR, fails: 0, last: { err: false, text: "2 products published" } });
    expect(lookAgain({ ...doc(), state: { ...next, nextAt: NOW } }, NOW + 24 * HOUR)).toBeNull(); // no number to read again
  });

  it("one that was not made, or stayed a draft, is a warning; it goes on", () => {
    const next = afterUpload(doc({ step: "uploading" }), end([made("published"), made("draft", "add 3 pictures")], { reason: "its title is too long" }, 3), NOW);
    expect(next).toMatchObject({ step: "upload", fails: 0, last: { err: true, text: "1 product published, 1 product saved as draft (add 3 pictures), 1 product not made: its title is too long" } });
    expect(afterUpload(doc(), end([made("draft")], {}, 1, false), NOW).last).toEqual({ at: NOW, err: false, text: "1 product saved as draft" });
  });

  it("none on sale although it was to publish is a failure: three in a row turn it off, so the shop does not fill with drafts", () => {
    const next = afterUpload(doc({ step: "uploading" }), end([made("draft", "no pictures"), made("draft")]), NOW);
    expect(next).toMatchObject({ step: "upload", nextAt: NOW + 24 * HOUR, fails: 1, last: { err: true, text: "None was published: 2 products saved as draft (no pictures)" } });
    expect(afterUpload(doc({ step: "uploading", fails: 2 }), end([], { reason: "nobody signed in" }, 2), NOW)).toMatchObject({ since: 0, last: { err: true, text: expect.stringMatching(/Turned off after 3 failures in a row.*nobody signed in/) } });
    expect(afterUpload(doc({ step: "uploading" }), { files: 0, failed: 0, cancelled: false, reason: "no line has an icon" }, NOW)).toMatchObject({ step: "upload", fails: 1, last: { text: "Nothing was uploaded: no line has an icon" } });
  });

  it("Cancel turns it off and says what is there", () => {
    expect(afterUpload(doc({ step: "uploading" }), end([made("published")], { cancelled: true }, 3), NOW)).toMatchObject({ since: 0, last: { err: false, text: "Turned off: you pressed Cancel. 1 product published" } });
  });

  it("a page closed in the middle of it never repeats the upload", () => {
    expect(resumed(doc({ step: "uploading" }), NOW)).toMatchObject({ step: "upload", nextAt: NOW + 24 * HOUR, last: { err: true, text: expect.stringMatching(/page was closed/) } });
    expect(resumed(doc({ nextAt: NOW - HOUR }), NOW).nextAt).toBe(NOW + MIN);
  });

  it("other hours start its wait again, and its times hold the upload back", () => {
    expect(withSettings(doc({ nextAt: NOW + HOUR }), { ...SET, everyH: 6 }, NOW).state.nextAt).toBe(NOW + 6 * HOUR);
    const day = new Date(NOW).getDay(), only = { fromDay: (day + 2) % 7, from: "08:00", toDay: (day + 2) % 7, to: "09:00", daily: false };
    expect(outsideTimes(doc({}, { ...SET, window: only }), NOW)).toBe(true);
  });

  it("comes back from the store; a step of another circle is none here", () => {
    const stored = (step: string) => JSON.stringify({ v: 1, settings: SET, state: { ...doc().state, step } });
    expect([parseAuto("creative-market", stored("upload")), parseAuto("creative-market", stored("submit")).state]).toEqual([doc(), AUTO_OFF]);
    expect(parseAuto("creative-market", JSON.stringify({ v: 1, settings: { ...SET, minIcons: -3 }, state: null })).settings.minIcons).toBe(0);
  });
});

describe("its words", () => {
  const forecast = { name: "Shop", icons: 2, files: 6, problem: null };
  it("tell the next upload and how many products it makes", () => {
    expect(autoLine(doc({ nextAt: NOW + 2 * HOUR }), forecast, NOW)).toEqual({ clock: "2:00:00", what: "Next upload to Creative Market", then: "makes 2 products with “Shop”" });
    expect(autoLine(doc(), forecast, NOW)).toMatchObject({ clock: "", what: "Uploads as soon as nothing else runs" });
    expect(autoLine(doc({ step: "uploading" }), null, NOW).what).toBe("Uploading now");
    expect(autoLine(doc({ nextAt: NOW + HOUR }), { ...forecast, problem: "nothing is left" }, NOW).then).toBe("cannot add anything now: nothing is left");
  });
});

describe("what it asks for", () => {
  const off: AutoDoc = { stock: "creative-market", settings: defaultsOf("creative-market"), state: AUTO_OFF };
  it("the fewest icons of a sheet, which the user has to write", () => {
    const draft = { ...draftOf(off, "ws"), on: true };
    expect([draft.icons, settingsOf("creative-market", draft, [FACTORY])]).toEqual(["", expect.stringMatching(/Creative Market: write how many icons a sheet must have at least/)]);
    for (const icons of ["0", "2.5", "x"]) expect(settingsOf("creative-market", { ...draft, icons }, [FACTORY])).toMatch(/how many icons/);
    const settings = settingsOf("creative-market", { ...draft, icons: "6" }, [FACTORY]);
    expect(settings).toMatchObject({ minIcons: 6, everyH: 24, factoryId: "f1", folder: "ws" });
    expect(savedDoc(off, { ...draft, icons: "6" }, settings, NOW).state).toMatchObject({ since: NOW, step: "upload", nextAt: NOW });
    expect(settingsOf("adobe-stock", { ...draft, icons: "" }, [FACTORY])).toMatchObject({ minIcons: 0 }); // asked of the market alone
  });
});

describe("the sheets it takes", () => {
  const COUNTS = [3, 6, 9, null, 12];
  const SHEETS = withSvg(packages("garden", 5, { sheet: true })).map((item, k) => ({ ...item, sheetIcons: COUNTS[k] ?? undefined }));
  const singles = withSvg(packages("pear", 3));
  const g = (assigned: Record<string, string[]> = {}, items = [...SHEETS, ...singles]) => ({ items, presetState: { ...DEFAULT_STOCK_STATE, targetOptions: CREATIVE_OPTIONS }, rowBadges: badgesOn(assigned), model: { prefs: { combineTitleDescription: false } } }) as unknown as StockUploadApi;
  const drawn = (minIcons: number, api = g()) => {
    putStockFactory({ ...FACTORY, lines: [{ ...FACTORY.lines[0], count: 50 }] });
    const got = planAutoUpload(api, { stock: "creative-market", factoryId: "f1", times: 1, minIcons });
    return "problem" in got ? got.problem : [...new Set(got.plan.lines.flatMap((l) => l.plan.tasks.map((t) => t.itemId)))].sort();
  };

  it("have at least that many icons; a sheet of unknown number is left out, 1 takes single icons too", () => {
    expect(drawn(6)).toEqual(["garden-1", "garden-2", "garden-4"]);
    expect(drawn(1)).toHaveLength(7);
    expect(drawn(40)).toBe("nothing listed has 40 or more icons");
    expect(drawn(0)).toMatch(/say how many icons/);
    expect(drawn(6, g(Object.fromEntries(SHEETS.map((s) => [s.id, [CREATIVE_ID]]))))).toBe("everything with 6 or more icons is already on Creative Market");
  });

  it("never include one of which nobody knows whether the shop has it", () => {
    beginCreative(["garden-1"]);
    expect([[...creativeOpen()], drawn(6)]).toEqual([["garden-1"], ["garden-2", "garden-4"]]);
  });
});
