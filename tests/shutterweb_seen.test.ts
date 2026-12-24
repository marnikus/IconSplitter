// @vitest-environment node
// Vision submission: what is recognized on a picture of Shutterstock's page. The places and
// colours come from the user's own screenshots of 2026-12-23 (fixtures/shutterweb/painted.ts).

import { describe, expect, it } from "vitest";
import { createCardBook, type SeenFace } from "../tools/bridge/shutterweb/cards.mjs";
import { knownNames, nameOfCard, nameOfTitle } from "../tools/bridge/shutterweb/names.mjs";
import { seePage } from "../tools/bridge/shutterweb/seen.mjs";
import { bar, card, form, page, painted, FRAME, type Text } from "./fixtures/shutterweb/painted";

const TITLE: Text[] = [[1739, 207, 773, 19, "Simple_icon_of_a_group_talking_together_with_a_long_name_that_needs_two_"], [1739, 242, 178, 19, "lines_of_text.eps"]];
const CHIPS: Text[] = [[2153, 612, 72, 12, "interface X"], [1748, 612, 154, 14, "accuracy X black X"], [1931, 612, 99, 11, "businessman X"], [2058, 612, 65, 11, "division X"]];

describe("the list of files", () => {
  it("finds every file with its cut name, its label and its frame, in reading order", () => {
    const seen = seePage(page([
      card(410, 440, "0001 -Casual_...everyday.eps", { attention: false }), card(90, 442, "0001-milk-an...ce_04_v1.eps"), card(90, 690, "0001-Minimal...teamwork.eps", { picked: true }),
    ], 3));
    expect(seen).toMatchObject({ onTab: true, images: 3, of: 1, form: null, dialog: null });
    expect(seen.cards.map((c) => [c.text, c.attention, c.picked])).toEqual([
      ["0001-milk-an...ce_04_v1.eps", true, false], ["0001 -Casual_...everyday.eps", false, false], ["0001-Minimal...teamwork.eps", true, true],
    ]);
    const { place, corner } = seen.cards[0];
    expect(place).toMatchObject({ x: 225, y: 352 }); // the middle of the picture
    expect(corner).toMatchObject({ x: 96, y: 282 }); // where the tick box is
  });

  it("finds a ready file by its green label, with its own name, its frame and its tick box", () => {
    // User, 2026-12-24: files that were ready were clicked, but never seen as chosen: all places lay a label's width too far right.
    const seen = seePage(page([card(97, 476, "0001-milk-an...ce_04_v1.eps", { attention: false }), card(400, 476, "0001-Casual_...everyday.eps", { attention: false, picked: true })], 2));
    expect(seen.cards.map((c) => [c.text, c.attention, c.picked])).toEqual([["0001-milk-an...ce_04_v1.eps", false, false], ["0001-Casual_...everyday.eps", false, true]]);
    expect(seen.cards.map((c) => [c.place.x, c.corner.x])).toEqual([[232, 103], [535, 406]]);
    const label = card(97, 476, "0001-milk-an...ce_04_v1.eps", { attention: false });
    label.texts.splice(1, 2, [102, 499, 142, 11, "Ready to submit Illustration"]); // read as one
    expect(seePage(page([label], 1)).cards).toMatchObject([{ text: "0001-milk-an...ce_04_v1.eps", place: { x: 232 } }]);
  });

  it("finds the same places and the same small picture however much of a file's name was read (the user's 95 files, 2026-12-24)", () => {
    const whole = card(410, 440, "0011-block-o...se_01_v1.eps", { picked: true, shade: 130 }), other = card(410, 690, "0010-slim-fe...re_01_v1.eps");
    const faces = [
      whole, { ...whole, texts: [[455, 440, 140, 15, "block-o...se_01 _vl .eps"] as Text] }, // its kind was not read, nor the start of its name
      { ...whole, texts: [[570, 444, 30, 11, ".eps"] as Text, ...whole.texts.slice(1)] }, { ...whole, texts: whole.texts.slice(1) },
    ].map((part) => seePage(page([part, other], 2)).cards[0]);
    for (const face of faces) expect({ ...face, text: "" }).toEqual({ ...faces[0], text: "" });
    expect(faces[0]).toMatchObject({ picked: true, attention: true });
  });

  it("does not count the mark of a ticked file as a part of its picture", () => {
    const [plain, ticked] = [false, true].map((picked) => seePage(page([card(410, 440, "0011-block-o...se_01_v1.eps", { picked })], 1)).cards[0]);
    expect(ticked.print).toEqual(plain.print);
    expect([plain.picked, ticked.picked]).toEqual([false, true]);
  });

  it("finds a file whose name, or whose kind, was not read", () => {
    const [nameless, kindless] = [card(90, 442, "a.eps"), card(410, 442, "0001-Fresh_h...tuce_and.eps")];
    const seen = seePage(page([{ ...nameless, texts: nameless.texts.slice(1) }, { ...kindless, texts: kindless.texts.slice(0, 1) }], 2));
    expect(seen.cards.map((c) => [c.text, c.attention])).toEqual([["", true], ["0001-Fresh_h...tuce_and.eps", true]]);
  });

  it("reads counts whose digits look like letters, and the pages", () => {
    const seen = seePage(painted([], FRAME(3).map(([x, y, w, h, t]): Text => [x, y, w, h, t.replace("Images (3)", "mages (IO)").replace("of 1", "of 12")])));
    expect(seen).toMatchObject({ images: 10, of: 12, next: { x: 1650, y: 211 } });
  });

  it("finds “Select page” in the dark bar over the tabs, and takes nothing else for it", () => {
    const files = [card(90, 440, "a_file_of_mine.eps", { picked: true }), card(410, 440, "b_file_of_mine.eps")];
    const seen = seePage(page([...files, bar(1, 2)], 2));
    expect(seen).toMatchObject({ onTab: true, images: 2, dialog: null, selectPage: { x: 549, y: 92 } });
    expect(seen.cards.map((c) => c.picked)).toEqual([true, false]);
    expect(seePage(page([...files, bar(2, 2, "Deselect page")], 2)).selectPage).toBeNull();
    expect(seePage(page(files, 2)).selectPage).toBeNull(); // "Select Ready to Submit" is another thing
  });

  it("is not the tab while another page is shown", () => {
    expect(seePage(painted([], [[20, 100, 30, 9, "Log in"], [20, 140, 60, 9, "Password"]]))).toMatchObject({ onTab: false, menu: false, cards: [], form: null });
    expect(seePage(painted([], [[13, 104, 29, 8, "Home"], [6, 164, 42, 9, "Eamings"], [300, 90, 90, 20, "Dashboard"]]))).toMatchObject({ onTab: false, menu: true });
  });
});

describe("the form", () => {
  it("reads every field, and says where to click", () => {
    const seen = seePage(page([card(90, 440, "Simple_icon_...f_text.eps", { picked: true }), form({
      title: TITLE, description: "Simple icon of a group talking together", category: "Objects", keywords: CHIPS, counter: "5/50 Keywords",
    })], 1));
    expect(seen.cut).toBe(1722);
    expect(seen.form).toMatchObject({
      title: "Simple_icon_of_a_group_talking_together_with_a_long_name_that_needs_two_lines_of_text.eps", description: "Simple icon of a group talking together",
      category: "Objects", imageType: "illustration", commercial: true, keywords: ["accuracy", "black", "businessman", "division", "interface"], typed: "", canSubmit: true, count: null,
      places: { save: { x: 1936, y: 1233 }, submit: { x: 2326, y: 1232 }, description: { y: 334 }, category1: { x: 2496, y: 418 }, keywords: { y: 542 }, imageType: { x: 2496, y: 895 } },
    });
  });

  it("knows an empty field from a filled one, a grey Submit, and what is not Commercial", () => {
    const { form: seen } = seePage(page([form({ title: [[1739, 207, 283, 19, "0001-soft-serve-cone_01 _vl .eps"]], counter: "O/5O Keywords", commercial: false, red: false })], 1));
    expect(seen).toMatchObject({ description: "", category: "", commercial: false, keywords: [], canSubmit: false });
  });

  it("counts the keywords by the page's own counter, and by the chips where that is not read", () => {
    const words = (counter: string) => seePage(page([form({ title: TITLE, keywords: CHIPS.slice(1), counter })], 1)).form!.keywords;
    expect(words("44/50 Keywords")).toHaveLength(44);
    expect(words("Keyw")).toEqual(["accuracy", "black", "businessman", "division"]);
  });

  it("takes from the form of several files only the buttons and the number", () => {
    const { rects, texts } = form({ title: [], counter: "" });
    const seen = seePage(page([{ rects, texts: [[1739, 207, 240, 19, "Multiple items selected"], [1921, 1227, 60, 11, "Save (4)"], [2304, 1227, 70, 10, "Submit (4)"]] }], 4));
    expect(texts.length).toBeGreaterThan(10);
    expect(seen.form).toMatchObject({ title: "", canSubmit: true, count: 4, places: { submit: { x: 2339, y: 1232 } } });
  });
});

it("sees a pop-up by the dimmed page behind it, and reads only the pop-up", () => {
  const seen = seePage(painted([[0, 0, 2530, 1258, [127, 127, 127]], [900, 500, 600, 240, [255, 255, 255]]], [...FRAME(1), [940, 540, 300, 16, "Do you own these files?"], [940, 640, 60, 14, "No"], [1100, 640, 60, 14, "Yes"]]));
  expect(seen.dialog).toEqual({ text: "Do you own these files? No Yes", buttons: [] });
});

describe("names", () => {
  const known = knownNames(["soft-serve-cone_01_v1.eps", "soft-serve-cone_02_v1.eps", "Minimal_people_with_a_boat.eps"]);
  it.each([
    ["0001-soft-serve-cone_01 _vl .eps", "soft-serve-cone_01_v1.eps"], ["soft-serve-cone_O2_v1.eps", "soft-serve-cone_02_v1.eps"],
    ["OOO7-Minimal_peopIe_with_a_boat.eps", "Minimal_people_with_a_boat.eps"], ["MinimaI peop1e_wlth a boat .eps", "Minimal_people_with_a_boat.eps"],
  ])("knows %s in spite of letters that look alike", (seen, name) => { expect(nameOfTitle(seen, known)).toBe(name); });

  it("gives no answer for a number, a word or a part that differs, nor where two files are possible", () => {
    for (const text of ["soft-serve-cone_03_v1.eps", "soft-serve-cone_01_v2.eps", "Minimal_people_with_a_coat.eps", "_with_a_boat.eps", "Boss-Minimal_people_with_a_boat.eps", ""]) expect(nameOfTitle(text, known)).toBeNull();
    expect(nameOfTitle("icon_1.eps", knownNames(["icon_1.eps", "icon_l.eps"]))).toBeNull();
  });

  it("never decides from a cut name: the picture is clicked for the full one", () => {
    expect(nameOfCard("0001-Minimal...a_boat.eps", known)).toBeNull();
    expect(nameOfCard("0001-Minimal_people_with_a_boat.eps", known)).toBe("Minimal_people_with_a_boat.eps");
  });
});

describe("the same file in the next picture", () => {
  const print = (shade: number) => Array.from({ length: 144 }, (_, i) => (i % 3 === 0 ? shade : 250));
  const face = (text: string, shade: number, patch: Partial<SeenFace> = {}): SeenFace => ({ text, print: print(shade), picked: false, attention: true, ...patch });
  const ids = (book: ReturnType<typeof createCardBook>, cards: SeenFace[]) => book.recognize(cards).map((c) => c.id);

  it("tells files with the same cut name apart by their pictures, in any order", () => {
    const book = createCardBook(knownNames(["one.eps"]));
    const [a, b] = [face("0001-Min...work.eps", 20), face("0001-Min...work.eps", 160)];
    const [idA, idB] = ids(book, [a, b]);
    expect(ids(book, [b, a])).toEqual([idB, idA]);
    expect(ids(book, [b])).toEqual([idB]); // the other one was sent
  });

  it("keeps a file whose name was read only in part, or whose label is gone, and the learned name", () => {
    const book = createCardBook(knownNames(["apple_on_white_table.eps"]));
    const [id] = ids(book, [face("0001-apple_...e_table.eps", 20)]);
    expect(book.recognize([face("e_table.eps", 24, { attention: false })])).toMatchObject([{ id, unsure: true, attention: false }]);
    book.learn(id, "apple_on_white_table.eps");
    expect(book.recognize([face("0001-appIe_...e_table.eps", 20)])).toMatchObject([{ id, unsure: false, name: "apple_on_white_table.eps" }]);
  });

  it.each(["0018-chopsti.eps", ".eps", "0018-chopsti...en_02", "en_02_v1.eps", "0018-ch0psti...en_O2 _vl .eps"])("keeps a file whose name was read as “%s”: what is not found again would count as sent", (part) => {
    const book = createCardBook(knownNames([]));
    const [id] = ids(book, [face("0018-chopsti...en_02_v1.eps", 20)]);
    expect(ids(book, [face(part, 20)])).toEqual([id]);
    expect(ids(book, [face("0018-chopsti...en_02_v1.eps", 20)])).toEqual([id]);
  });

  it("keeps a file whose name was read as nonsense by its picture, also when a file before it looks the same", () => {
    const drawn = (shade: number) => print(shade).map((v, k) => (k % 5 === 0 ? 255 : v));
    const book = createCardBook(knownNames([]));
    const [salt, rice, twin] = [face("0010-salt-sh...le_01_v1.eps", 0, { print: drawn(20) }), face("0005-rice-an...le_04_v1.eps", 0, { print: drawn(90) }), face("0019-crossed...fe_03_v1.eps", 0, { print: drawn(90) })];
    const all = ids(book, [salt, rice, twin]);
    expect(ids(book, [{ ...salt, text: "0010-salt-sh..0010-salt-sh....eps" }, { ...rice, text: "nce an..•-" + "zzzz.eps" }, twin])).toEqual(all);
    // White squares say nothing: the pictures of these are still loading.
    expect(ids(book, [face("0001-pear_o...e_chair.eps", 255), face("0002-plum_o...e_floor.eps", 255)]).filter((id) => all.includes(id))).toEqual([]);
  });

  it("keeps the files of a list by their places while their pictures come, however little was read of a name (user, 2026-12-24: “.eps”)", () => {
    const names = ["0001-Simple_...wl_holds.eps", "0001-steamin...up_03_v1.eps", "0001-two-whe...ks_02_v1.eps"], book = createCardBook(knownNames([]));
    const all = ids(book, names.map((name) => face(name, 255)));
    const now = book.recognize([face(names[0], 20), face(names[1], 90), face(".eps", 160)]);
    expect(now.map((c) => c.id)).toEqual(all);
    expect(now[2]).toMatchObject({ name: names[2], half: false }); // the better reading is kept
    expect(ids(book, [face(names[0], 20), face(names[1], 90), face(names[2], 160)])).toEqual(all);
    expect(ids(book, [face(names[0], 20), face("0007-stearn n..-.eps", 91), face(names[2], 160)])).toEqual(all); // even its number was misread
    expect(ids(book, [face(names[0], 20), face("0007-another...e_01_v1.eps", 130), face(names[2], 160)])[1]).not.toBe(all[1]); // another file came
    expect(ids(book, [face(names[1], 90), face(names[2], 160)])).toEqual(all.slice(1)); // the first one was sent
    expect(book.recognize([face(".eps", 230), face(names[1], 90)])[0]).toMatchObject({ half: true }); // nothing better is known
  });

  it("goes by the name between two files whose pictures are all but the same", () => {
    const book = createCardBook(knownNames([]));
    const [first, second] = ids(book, [face("0015-slim-fe...re_02_v1.eps", 100), face("0010-slim-fe...re_01_v1.eps", 101)]);
    expect(ids(book, [face("0010-slim-fe...re_01_v1.eps", 100)])).toEqual([second]);
    expect(ids(book, [face("0010-slim-fe...re_01_v1.eps", 100), face("0015-slim-fe...re_02_v1.eps", 101)])).toEqual([second, first]);
  });

  it("does not take a new file for one that is gone", () => {
    const book = createCardBook(knownNames(["x.eps"]));
    const [old] = ids(book, [face("0001-apple_...e_table.eps", 20)]);
    expect(ids(book, [face("0001-pear_o...e_chair.eps", 200)])).not.toContain(old);
  });
});
