// @vitest-environment node
// Vision submission: what is recognized on a picture of Shutterstock's page. The places and
// colours come from the user's own screenshots of 2026-12-23 (fixtures/shutterweb/painted.ts).

import { describe, expect, it } from "vitest";
import { createCardBook, type SeenFace } from "../tools/bridge/shutterweb/cards.mjs";
import { knownNames, nameOfCard, nameOfTitle } from "../tools/bridge/shutterweb/names.mjs";
import { seePage } from "../tools/bridge/shutterweb/seen.mjs";
import { card, form, page, painted, FRAME, type Text } from "./fixtures/shutterweb/painted";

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

  it("finds a file whose name, or whose kind, was not read", () => {
    const [nameless, kindless] = [card(90, 442, "a.eps"), card(410, 442, "0001-Fresh_h...tuce_and.eps")];
    const seen = seePage(page([{ ...nameless, texts: nameless.texts.slice(1) }, { ...kindless, texts: kindless.texts.slice(0, 1) }], 2));
    expect(seen.cards.map((c) => [c.text, c.attention])).toEqual([["", true], ["0001-Fresh_h...tuce_and.eps", true]]);
  });

  it("reads counts whose digits look like letters, and the pages", () => {
    const seen = seePage(painted([], FRAME(3).map(([x, y, w, h, t]): Text => [x, y, w, h, t.replace("Images (3)", "mages (IO)").replace("of 1", "of 12")])));
    expect(seen).toMatchObject({ images: 10, of: 12, next: { x: 1650, y: 211 } });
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

  it("does not take a new file for one that is gone", () => {
    const book = createCardBook(knownNames(["x.eps"]));
    const [old] = ids(book, [face("0001-apple_...e_table.eps", 20)]);
    expect(ids(book, [face("0001-pear_o...e_chair.eps", 200)])).not.toContain(old);
  });
});
