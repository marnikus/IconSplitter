// @vitest-environment node
// Vision submission: how the recognized page is worked. Clicks go where something was seen,
// the full name comes from a click on the picture, and what is not certain is not done.

import { describe, expect, it, vi } from "vitest";
import { runShutterSubmit } from "../tools/bridge/shutterweb/flow.mjs";
import type { ShutterPage, ShutterReading } from "../tools/bridge/shutterweb/page.mjs";
import { sightPage } from "../tools/bridge/shutterweb/sight.mjs";
import { SIZES, type Picture } from "../tools/bridge/webdriver/eyes.mjs";
import { bar, card, form, page, painted, FRAME, type Text } from "./fixtures/shutterweb/painted";

const NAMES = ["Minimal_people_in_a_garden_teamwork.eps", "Minimal_people_with_a_boat_teamwork.eps"];
const CUT = "0001-Minimal...teamwork.eps";
const title = (name: string): Text[] => [[1739, 207, 400, 19, name]];
const left = (picked = false) => card(90, 440, CUT, { picked, shade: 40 });
const right = (picked = false) => card(410, 440, CUT, { picked, shade: 160 });

function robot(first: Picture, blindMs = 60_000) {
  const shown = { pic: first, url: "http://127.0.0.1:1/portfolio/not_submitted/photo" };
  const done: string[] = [];
  const looks: Array<number | undefined> = [];
  const hands = {
    click: vi.fn(async ({ x, y }: { x: number; y: number }, o?: { ctrl?: boolean; shift?: boolean }) => { done.push(`${o?.ctrl ? "ctrl+" : ""}${o?.shift ? "shift+" : ""}click ${Math.round(x)},${Math.round(y)}`); }),
    away: async () => null, up: async () => { done.push("up"); }, press: async (key: string) => { done.push(key); }, write: async (text: string) => { done.push(`type ${text}`); },
  };
  const stage = { fit: vi.fn(async () => false), grow: vi.fn(async () => false), normal: vi.fn(async () => false) };
  const eyes = { look: async (_cut?: number | null, sharp?: number) => { looks.push(sharp); return shown.pic; }, stop: vi.fn() };
  const seen: ShutterPage = sightPage({ eyes, hands, stage, address: async () => shown.url, go: async () => { done.push("go"); }, lookMs: 0, blindMs }, NAMES, "http://127.0.0.1:1");
  return { seen, shown, done, looks, stage };
}

describe("the page as it is seen", () => {
  it("shows cut names as unsure, and learns the full one from the title after a click on the picture", async () => {
    const { seen, shown, done } = robot(page([left(), right()], 2));
    const before = (await seen.read())!;
    expect(before.cards.map((c) => [c.unsure, c.picked])).toEqual([[true, false], [true, false]]);
    await seen.only!(before.cards[1].id);
    expect(done).toEqual(["click 545,350"]);
    shown.pic = page([left(), right(true), form({ title: title("0002-MinimaI_people_with_a_boat_teamwork.eps"), counter: "0/50 Keywords" })], 2);
    expect(await seen.read()).toMatchObject({ cards: [{ unsure: true }, { id: before.cards[1].id, unsure: false, name: NAMES[1], picked: true }], form: { title: NAMES[1], category: "" } });
    shown.pic = page([left(), right()], 2);
    expect((await seen.read())!.cards.map((c) => c.name)).toEqual([CUT, NAMES[1]]);
  });

  it("looks a second time, at another size, before it believes a title it does not know", async () => {
    const { seen, looks } = robot(page([left(true), form({ title: title("Somebody_elses_file.eps"), counter: "0/50 Keywords" })], 1));
    expect((await seen.read())!.cards).toMatchObject([{ name: "Somebody_elses_file.eps", unsure: false }]);
    expect(looks).toEqual(SIZES.slice(0, 2));
  });

  it("does not take a part of a title for a name, however often it is read so, and reads on for the whole one", async () => {
    const part = [left(true), form({ title: title("0002-MinimaI_peop"), counter: "0/50 Keywords" })], whole = [left(true), form({ title: title("Somebody_elses_file.eps"), counter: "0/50 Keywords" })];
    const { seen, shown, looks } = robot(page(part, 1));
    setTimeout(() => { shown.pic = page(whole, 1); }, 0);
    const reads = seen.read();
    expect((await reads)!.cards).toMatchObject([{ name: "Somebody_elses_file.eps", unsure: false }]);
    expect(new Set(looks)).toEqual(new Set(SIZES));
    const never = robot(page(part, 1));
    expect((await never.seen.read())!.cards).toMatchObject([{ name: CUT, unsure: true }]); // it stays unsure, and the run goes on
  });

  it("looks again, at another size, when only the end of a file's name was read and no more of it is known", async () => {
    const { seen, shown, looks } = robot(page([left(), card(410, 440, ".eps", { shade: 160 })], 2));
    const bad = shown.pic, good = page([left(), right()], 2);
    Object.defineProperty(shown, "pic", { get: () => (looks.at(-1) === SIZES[0] ? bad : good) });
    expect((await seen.read())!.cards.map((c) => c.name)).toEqual([CUT, CUT]);
    expect(looks).toEqual(SIZES.slice(0, 2));
    const never = robot(bad);
    expect((await never.seen.read())!.cards).toHaveLength(2); // no size helps: the run goes on all the same
  });

  it("reads on in the size that helped", async () => {
    const good = page([left(true), form({ title: title(NAMES[0]), counter: "9/50 Keywords" })], 1), blurred = page([left(true)], 1);
    const { seen, shown, looks } = robot(good);
    Object.defineProperty(shown, "pic", { get: () => (looks.at(-1) === SIZES[1] ? good : blurred) });
    for (let i = 0; i < 4; i += 1) await seen.read();
    expect(looks).toEqual([SIZES[0], SIZES[1], SIZES[1], SIZES[1]]);
    expect((await seen.read())!.form).not.toBeNull();
  });

  it("does not go on while a file is missing on the picture, and says how many it recognized", async () => {
    const { seen, looks } = robot(page([left()], 2));
    expect(await seen.read()).toBeNull();
    expect(seen.why!()).toMatch(/^the program recognized 1 of 2 files on the picture of the page.*“Page code”/);
    expect(new Set(looks)).toEqual(new Set(SIZES));
  });

  it("makes the page higher when files are cut off, and not again while that shows no more of them", async () => {
    const { seen, shown, stage } = robot(page([left()], 3));
    stage.grow.mockResolvedValue(true);
    expect(await seen.read()).toBeNull();
    expect(await seen.read()).toBeNull();
    expect(stage.grow).toHaveBeenCalledTimes(1);
    shown.pic = page([left(), right()], 3);
    await seen.read();
    expect(stage.grow).toHaveBeenCalledTimes(2);
    shown.pic = page([], 3); // the frame of the page, its files not loaded yet
    await seen.read();
    expect(stage.grow).toHaveBeenCalledTimes(2);
  });

  it("makes the page higher when the form of a chosen file does not fit, once, and only after every size was tried", async () => {
    const half = form({ title: title(NAMES[0]), counter: "9/50 Keywords" });
    const { seen, shown, stage } = robot(page([left(true), { ...half, texts: half.texts.filter(([, y]) => y < 860 || y > 1200) }], 1)); // the last fields are further down
    for (let i = 0; i < SIZES.length; i += 1) await seen.read();
    expect(stage.grow).not.toHaveBeenCalled();
    for (let i = 0; i < 9; i += 1) await seen.read();
    expect(stage.grow).toHaveBeenCalledTimes(1);
    shown.pic = page([left(true), half], 1);
    expect((await seen.read())!.form).toMatchObject({ imageType: "illustration" });
  });

  it("scrolls back up when the tabs are out of sight: the window is a normal one, and the person may have scrolled it", async () => {
    const { seen, shown, done } = robot(page([left()], 1));
    await seen.read();
    expect(done).toEqual([]);
    shown.pic = painted([], []);
    await seen.read();
    expect(done).toEqual(["up"]);
  });

  it("does not look for ever at a page it cannot make out: it stops and says what it saw", async () => {
    const { seen } = robot(page([left()], 2), 0);
    await expect(seen.read()).rejects.toMatchObject({ code: "page", message: expect.stringMatching(/could not make out.*recognized 1 of 2 files.*“Page code”/) });
  });

  it("keeps the size while the tab's name is missed on a picture or two, and gives up when no size helps", async () => {
    const good = page([left()], 1), blank = painted([], []);
    const { seen, shown, stage } = robot(good);
    await seen.read();
    shown.pic = blank;
    expect(await seen.read()).toMatchObject({ onTab: false });
    expect(await seen.read()).toMatchObject({ onTab: false });
    expect(stage.normal).not.toHaveBeenCalled();
    // In the window's size it is recognized, in the robot's it is not.
    stage.normal.mockImplementation(async () => { shown.pic = good; return true; });
    stage.fit.mockImplementation(async () => { shown.pic = painted([[0, 0, 9, 9, [1, 2, 3]]], []); return true; });
    await expect((async () => { for (let i = 0; i < 40; i += 1) await seen.read(); })()).rejects.toThrow(/could not make out/);
    expect(stage.normal.mock.calls.length).toBeLessThanOrEqual(3);
  });

  it("gives the person a page of the window's size: for the sign-in and for a question", async () => {
    const { seen, shown, stage } = robot(page([left()], 1));
    await seen.read();
    expect([stage.fit.mock.calls.length, stage.normal.mock.calls.length]).toEqual([1, 0]);
    shown.pic = painted([[0, 0, 2530, 1258, [127, 127, 127]], [900, 500, 600, 240, [255, 255, 255]]], [...FRAME(1), [940, 540, 300, 16, "Do you own these files?"]]);
    expect(await seen.read()).toMatchObject({ dialog: { text: "Do you own these files?" } });
    expect([stage.fit.mock.calls.length, stage.normal.mock.calls.length]).toEqual([1, 1]);
  });

  it("takes no picture of the sign-in page: its address says enough", async () => {
    const { seen, shown, looks, stage } = robot(painted([], []));
    for (const url of ["https://accounts.example/login", "http://127.0.0.1:1/login?next=x"]) {
      shown.url = url;
      expect(await seen.read()).toMatchObject({ signedIn: false, home: false, onTab: false, path: "/login", cards: [], form: null });
    }
    expect(looks).toEqual([]);
    expect(stage.normal).toHaveBeenCalledTimes(2);
  });
});

describe("what it does", () => {
  it("loads the page again without giving it another size", async () => {
    const { seen, done, stage } = robot(page([left()], 1));
    await seen.open();
    expect(done).toEqual(["go"]);
    expect(stage.normal).not.toHaveBeenCalled();
  });

  it("chooses all files with a click on the first and Shift on the last, and reads their common form", async () => {
    const { seen, shown, done } = robot(page([left(), right()], 2));
    await seen.read();
    expect(await seen.all!()).toBe(true);
    expect(done).toEqual(["click 225,350", "shift+click 545,350"]);
    const several = form({ title: [[1739, 190, 80, 13, "Deselect all"], [1739, 230, 240, 19, "Multiple items selected"]], counter: "-/50 Keywords", several: true });
    shown.pic = page([left(true), right(true), several], 2);
    expect(await seen.read()).toMatchObject({ cards: [{ picked: true, unsure: true }, { picked: true, unsure: true }], form: { title: "Multipleitemsselected", category: "", canSubmit: true } });
    done.length = 0;
    await seen.openChoices("category1");
    expect(done).toEqual(["click 2496,418"]);
    shown.pic = page([left(true), right(true), form({ title: [[1739, 230, 240, 19, "Multiple items selected"]], category: "Objects", counter: "-/50 Keywords", several: true })], 2);
    expect((await seen.read())!.form).toMatchObject({ category: "Objects" });
  });

  it("presses “Select page”, the one thing above the tabs it may press, and only when it stands there", async () => {
    const { seen, shown, done } = robot(page([left(true), right()], 2));
    expect((await seen.read())!.selectPage).toBe(false);
    expect(await seen.selectPage()).toBe(false);
    shown.pic = page([left(true), right(), bar(1, 2)], 2);
    expect((await seen.read())!.selectPage).toBe(true);
    expect(await seen.selectPage()).toBe(true);
    expect(done).toEqual(["click 549,92"]);
    shown.pic = page([left(true), right(), bar(1, 2), { rects: [], texts: [[560, 100, 41, 12, "Delete"]] }], 2);
    await seen.read();
    await expect(seen.selectPage()).rejects.toThrow(/next to “Delete”/);
  });

  it("ticks with Ctrl on the picture; when that does nothing, on the tick box, and from then on there", async () => {
    const { seen, done } = robot(page([left(), right()], 2));
    const [a, b] = (await seen.read())!.cards;
    for (const id of [a.id, a.id, b.id]) await seen.toggle(id);
    expect(done).toEqual(["ctrl+click 225,350", "click 96,280", "click 416,280"]);
    expect(await seen.only!(b.id)).toBe(false);
  });

  it("types only into the form of the file it means", async () => {
    const { seen, done } = robot(page([left(true), form({ title: title(NAMES[0]), counter: "0/50 Keywords" })], 1));
    await seen.read();
    expect(await seen.setDescription(NAMES[1], "wrong file")).toBe(false);
    expect(done).toEqual([]);
    expect(await seen.setDescription(NAMES[0], "People in a green garden")).toBe(true);
    expect(done).toEqual(["click 1829,334", "type People in a green garden", "Tab"]);
  });

  it("chooses from a list by what appeared when it was opened", async () => {
    const base = [left(true), form({ title: title(NAMES[0]), counter: "9/50 Keywords" })];
    const { seen, shown, done } = robot(page(base, 1));
    await seen.read();
    await seen.openChoices("category1");
    shown.pic = page([...base, { rects: [], texts: [[1755, 600, 60, 15, "0bjects"], [1755, 760, 60, 15, "People"]] }], 1);
    expect(await seen.choices()).toEqual(["0bjects", "People"]);
    expect(await seen.pick("Robots")).toBe(false);
    expect(await seen.pick("Objects")).toBe(true);
    expect(done).toEqual(["click 2496,418", "click 1785,608"]);
  });

  it("presses Submit only while exactly the wanted files are seen as ticked", async () => {
    const ready = form({ title: title(NAMES[0]), counter: "9/50 Keywords" });
    const { seen, shown, done } = robot(page([left(true), right(), ready], 2));
    const [a, b] = (await seen.read())!.cards.map((c) => c.id);
    expect([await seen.submit([b]), await seen.submit([a, b])]).toEqual([false, false]);
    shown.pic = page([left(true), right(), form({ title: title(NAMES[0]), counter: "9/50 Keywords", red: false })], 2);
    expect(await seen.submit([a])).toBe(false);
    expect(done).toEqual([]);
    shown.pic = page([left(true), right(), ready], 2);
    await seen.submit([a]);
    expect(done).toEqual(["click 2326,1232"]);
  });

  it("never presses anything above the tabs, where “Delete” stands, also when that word was not read", async () => {
    const { seen, shown, done } = robot(page([left(true), form({ title: title(NAMES[0]), counter: "9/50 Keywords" })], 1));
    await seen.read();
    await seen.openChoices("category1");
    done.length = 0;
    shown.pic = page([left(true), form({ title: title(NAMES[0]), counter: "9/50 Keywords" }), { rects: [], texts: [[1200, 96, 50, 14, "Objects"]] }], 1);
    expect(await seen.choices()).toEqual(["Objects"]);
    await expect(seen.pick("Objects")).rejects.toThrow(/above the list/);
    expect(done).toEqual([]);
  });

  it("never presses anything next to “Delete”", async () => {
    const { seen, done } = robot(page([left(true), form({ title: title(NAMES[0]), counter: "0/50 Keywords" }), { rects: [], texts: [[1950, 1200, 41, 12, "Delete"]] }], 1));
    await seen.read();
    await expect(seen.save()).rejects.toThrow(/next to “Delete”/);
    expect(done).toEqual([]);
  });
});

it("asks for the full name of a cut card only when its texts may be in the open list", async () => {
  const names: Record<string, string> = { "card-1": "Somebody_elses_file.eps", "card-2": NAMES[1] };
  let picked: string[] = [];
  const done = new Set<string>();
  const clicks: string[] = [];
  const one = () => picked.length === 1;
  const reading = (): ShutterReading => ({
    origin: "", path: "", onSite: true, signedIn: true, home: false, signIn: false, onTab: true, lang: null, pending: 0, images: 2, page: { n: 1, of: 1 }, dialog: null, notice: "", selectPage: false,
    cards: Object.keys(names).map((id) => ({ id, name: CUT, unsure: true, picked: picked.includes(id), attention: !done.has(id) })),
    form: picked.length === 0 ? null : {
      title: one() ? names[picked[0]] : "Multipleitemsselected", description: "A title of five words", category: "Objects", imageType: "illustration", commercial: true,
      keywords: ["a", "b", "c", "d", "e", "f", "g"], typed: "", canSubmit: true, count: one() ? null : picked.length, errors: "",
    },
  });
  const never = async () => { throw new Error("not to be used"); };
  const only = async (id: string) => { clicks.push(id); picked = [id]; return true; };
  const save = async () => { if (one()) done.add(picked[0]); return true; }; // for both at once it was not enough
  const fake: ShutterPage = {
    open: async () => { picked = []; }, read: async () => reading(), only, save, selectPage: never, toggle: async (id) => { picked = picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id]; }, submit: never, choices: never,
    nextPage: never, setDescription: never, typeKeywords: never, enterKeywords: never, openChoices: never, pick: never, closeChoices: never, commercial: never,
  };
  const timing = { pollMs: 1, tickMs: 1, calmReads: 1, fieldMs: 200, againMs: 50, loadMs: 200, loginMs: 200, savedMs: 20 };
  const texts = [{ name: NAMES[1], description: "A title of five words", keywords: [] }];
  expect(await runShutterSubmit(fake, { category: "Objects", stopBeforeSubmit: true, files: [] }, timing)).toMatchObject({ ok: true, tried: null, stuck: [{ name: CUT }, { name: CUT }] });
  expect(clicks).toEqual([]);
  expect(await runShutterSubmit(fake, { category: "Objects", stopBeforeSubmit: true, files: texts }, timing)).toMatchObject({
    ok: true, tried: 1, filled: 1, stuck: [{ name: "Somebody_elses_file.eps", reason: expect.stringMatching(/title or keywords are missing/) }],
  });
  expect(clicks).toEqual(["card-1", "card-2"]);
});
