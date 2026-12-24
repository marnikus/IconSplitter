// seen.mjs — Shutterstock's page "Not submitted" as it is SEEN: from a picture (words with
// their places, colours: ../webdriver/eyes.mjs) to files, form and pop-up, with the
// places to click. Pure. Measured on the user's own screenshots (2026-12-23): a blue frame
// is a ticked file, an orange label "Needs attention", a green one "Ready to submit", blue letters the chosen Usage, a
// red Submit one that can be pressed, a dimmed page an open pop-up. The page's own words are
// few and known: one is taken for what it is also with a letter or two misread (`like`).

import { distance, fold } from "./names.mjs";

const BLUE = ([r, g, b]) => r < 90 && g > 80 && g < 160 && b > 200;
const ORANGE = ([r, g, b]) => r > 225 && g > 140 && g < 205 && b < 70;
const COLOURED = (rgb) => Math.max(...rgb) - Math.min(...rgb) > 60;
const RED = ([r, g, b]) => r > 200 && g < 110 && b < 120;
const light = ([r, g, b]) => (r + g + b) / 3;

/** Words further apart than this belong to two things. */
const WORD_GAP = 13;
/** A card, from the left edge of its texts: how wide its name may be, its picture above the name. */
const NAME_WIDE = 222;
const PICTURE = { wide: 270, from: 158, to: 14 };

/** The recognizer joins what stands in one row; here every label is one piece again. */
export function piecesOf(lines) {
  const pieces = [];
  for (const line of lines) {
    let own = null;
    for (const word of line.words) {
      if (own !== null && word.x - (own.x + own.w) < WORD_GAP) {
        const right = Math.max(own.x + own.w, word.x + word.w), low = Math.max(own.y + own.h, word.y + word.h), y = Math.min(own.y, word.y);
        Object.assign(own, { text: `${own.text} ${word.text}`, w: right - own.x, y, h: low - y });
      } else { own = { text: word.text, x: word.x, y: word.y, w: word.w, h: word.h }; pieces.push(own); }
    }
  }
  return pieces;
}

/** Does a text begin with a word of the page, but for `most` letters the recognizer got wrong? */
function like(text, word, most = 2) {
  const wanted = fold(word);
  return distance(fold(text).slice(0, wanted.length), wanted, most) <= most;
}

const DIGITS = { O: "0", o: "0", Q: "0", I: "1", l: "1", "|": "1", i: "1", S: "5", s: "5", Z: "2", B: "8" };
const digits = (text) => { const all = text.replace(/[OoQIl|iSsZB]/g, (c) => DIGITS[c]).replace(/\D/g, ""); return all === "" ? null : Number(all); };
/** The number in brackets of "Images (5)". */
const bracket = (piece) => digits(/[([{]([^)\]}]*)/.exec(piece?.text ?? "")?.[1] ?? "");

const middle = (p) => ({ x: Math.round(p.x + p.w / 2), y: Math.round(p.y + p.h / 2) });
const inRows = (list) => [...list].sort((a, b) => (Math.abs(a.y - b.y) > 7 ? a.y - b.y : a.x - b.x));
const joined = (list, by = " ") => inRows(list).map((p) => p.text).join(by).trim();

/** How many points of a box have a colour. */
function count(pic, { x, y, w, h }, is) {
  let n = 0;
  for (let py = y; py < y + h; py += 1) for (let px = x; px < x + w; px += 1) if (is(pic.at(px, py))) n += 1;
  return n;
}

/** The coloured label left of a file's kind ("Illustration"), whatever it says: its left edge, null when there is none. */
function labelEdge(pic, tag) {
  // Letters stand on the label, so a column of it counts when any of its points has its colour.
  const label = (x) => count(pic, { x, y: tag.y - 3, w: 1, h: tag.h + 6 }, COLOURED) > 0;
  let x = Math.round(tag.x) - 3;
  while (x > tag.x - 24 && !label(x)) x -= 1;
  if (!label(x)) return null;
  while (label(x - 1)) x -= 1;
  return x;
}

/** From a file's name down to its coloured label. */
const LABEL_BELOW = 18;
/** The height of a file's name by its label, to the point: what was read of the name may lack its high letters. */
function rowOf(pic, left, row) {
  // The edges of letters are coloured as well, but only in points; a label is a patch.
  const patch = (y) => [1, 2, 3].every((dx) => [0, 1, 2].every((dy) => COLOURED(pic.at(left + dx, y + dy))));
  for (let y = Math.round(row) + 6; y < row + 40; y += 1) if (patch(y)) return y - LABEL_BELOW;
  return null;
}

/** Where a ticked file has its round mark: it is no part of the picture. */
const MARKED = (r, c) => r < 3 && c < 3;

/** A few points of the picture: two files with the same short name still look different. */
function printOf(pic, left, nameY) {
  const print = [];
  for (let r = 0; r < 9; r += 1) for (let c = 0; c < 16; c += 1) {
    const x = left + (c + 0.5) * PICTURE.wide / 16, y = nameY - PICTURE.from + (r + 0.5) * (PICTURE.from - PICTURE.to) / 9;
    let sum = 0;
    for (const [dx, dy] of [[0, 0], [2, 0], [0, 2], [-2, 0], [0, -2]]) sum += light(pic.at(x + dx, y + dy));
    print.push(MARKED(r, c) ? 0 : Math.round(sum / 5));
  }
  return print;
}

/** One file: `left` = where its texts begin, `row` = the height of its name. */
function cardOf(pic, pieces, { left, row }) {
  const name = pieces.filter((p) => Math.abs(p.y - row) < 12 && p.x > left - 8 && p.x < left + NAME_WIDE);
  const y = rowOf(pic, left, row) ?? (name.length > 0 ? Math.min(...name.map((p) => p.y)) : row);
  return {
    text: joined(name, ""), attention: count(pic, { x: left - 2, y: y + 15, w: 80, h: 24 }, ORANGE) > 150, print: printOf(pic, left, y),
    picked: count(pic, { x: left - 15, y: y - 10, w: 12, h: 30 }, BLUE) >= 25,
    place: { x: Math.round(left + PICTURE.wide / 2), y: Math.round(y - 90) }, corner: { x: Math.round(left + 6), y: Math.round(y - 160) },
  };
}

const isKind = (word) => like(word, "illustration", 3) || like(word, "photo", 1) || like(word, "vector", 1);
const FILE = /\.\s?(?:eps|jpe?g|ai|svg|png)$/i;
/** From a file's kind up to its name. */
const KIND_BELOW = 22;

/** Files stand in columns: of a name whose start was not read, the column of the others says where it begins. */
function inColumns(found) {
  const columns = found.filter((at) => at.sure).map((at) => at.left);
  return found.map((at) => (at.sure ? at : { ...at, left: Math.max(...columns.filter((x) => x < at.left + 8 && at.left - x < NAME_WIDE), -Infinity) })).map((at, i) => (at.left > 0 ? at : found[i]));
}

/** Every file shows its kind and its name; one of the two is enough to find it. */
function cardsOf(pic, pieces, top, right) {
  const inGrid = pieces.filter((p) => p.y > top && p.x < right);
  const kinds = inGrid.flatMap((p) => {
    // A label joined to "Needs attention" ends with the file's kind all the same.
    const last = p.text.split(" ").at(-1);
    if (!isKind(last)) return [];
    const tag = { ...p, x: p.x + p.w * (1 - last.length / p.text.length) };
    const edge = labelEdge(pic, tag);
    return [{ left: edge ?? tag.x - 4, sure: edge !== null, y: tag.y - KIND_BELOW, row: tag.y - KIND_BELOW, x: tag.x }];
  });
  const near = (a, p) => Math.abs(a.row - p.y) < 14 && p.x > a.left - 12 && p.x < a.left + NAME_WIDE;
  const names = inGrid.filter((p) => FILE.test(p.text) && p.text.length > 8 && !kinds.some((k) => near(k, p))).map((p) => ({ left: p.x, sure: false, y: p.y, row: p.y, x: p.x }));
  return inRows(inColumns([...kinds, ...names])).map((at) => cardOf(pic, pieces, at));
}

/** The line under a field: a place above it is inside the field, whether its label has moved up or not. */
function fieldLine(pic, label, left) {
  const xs = [4, 60, 160, 260].map((dx) => left + dx);
  for (let y = Math.round(label.y + label.h + 2); y < label.y + 90; y += 1) {
    if (xs.every((x) => light(pic.at(x, y)) < 185) && xs.every((x) => light(pic.at(x, y - 3)) > 215)) return y;
  }
  return null;
}

/** The chips "accuracy X black X"; the counter says how many there are, so a missed one is still counted. */
function wordsOf({ own: pieces, keywords: label, many, counter, suggested }) {
  const line = counter ?? many;
  if (line === undefined) return [];
  const text = joined(pieces.filter((p) => p.y > line.y + 14 && p.y < suggested.y - 4 && p.x >= label.x - 6));
  const read = text.split(/\s+[Xx×✕]+(?=\s|$)/).map((w) => w.trim().toLowerCase()).filter((w) => w !== "");
  const n = digits(counter?.text.split("/")[0] ?? "") ?? read.length;
  return Array.from({ length: n }, (_, i) => read[i] ?? `?${i + 1}`);
}

/** The form for several files says "Multiple …" at a field until a value is chosen for all. */
const isCategory = (p) => like(p.text, "category") || like(p.text, "multiple categories", 4);
const isDescription = (p) => p.text.length < 25 && (like(p.text, "description") || like(p.text, "multiple descriptions", 4));
/** Its title, without the space between the words. */
export const SEVERAL = "Multipleitemsselected";

function fieldsOf(pic, pieces, save) {
  const right = inRows(pieces.filter((p) => p.x > pic.width / 2 && p.y < save.y));
  const after = (label, test) => right.find((p) => p.y > (label?.y ?? 0) + 12 && test(p));
  const description = right.find(isDescription), category = after(description, isCategory), second = after(category, isCategory);
  const keywords = after(second, (p) => p.text.length < 12 && like(p.text, "keywords")), kind = after(keywords, (p) => like(p.text, "image type"));
  const usage = after(kind, (p) => like(p.text, "usage", 1)), commercial = after(usage, (p) => like(p.text.split(" ").at(-1), "commercial"));
  if ([description, category, second, keywords, kind, usage].includes(undefined)) return null;
  const left = Math.min(description.x, category.x, keywords.x);
  const own = right.filter((p) => p.x >= left - 6);
  const between = (a, b) => own.filter((p) => p.y > a.y + a.h - 2 && p.y + p.h < b.y + 2);
  const few = own.find((p) => /^minimum 5/i.test(p.text)) ?? { y: (fieldLine(pic, description, left) ?? category.y) + 2 };
  const many = own.find((p) => /^minimum 7/i.test(p.text)), counter = own.find((p) => /^.{1,3}\/\s*[5s][0oO]\b/i.test(p.text));
  const suggested = own.find((p) => /^keyword sugg/i.test(p.text)) ?? { y: kind.y };
  return { left, own, description, category, second, keywords, kind, usage, commercial, between, few, many, counter, suggested };
}

/** A place inside a field, near its right end for a list (its arrow), else at its text. */
const fieldPlace = (pic, f, label, list) => {
  const line = fieldLine(pic, label, f.left);
  return line === null ? null : { x: list ? Math.round(pic.width - 34) : f.left + 90, y: line - 15 };
};

/** The panel of the form is grey, from its left edge to the page's right one; null when there is none. */
function panelEdge(pic, y) {
  const grey = (x) => pic.at(x, y).every((c) => c > 240 && c < 250);
  let x = Math.round(pic.width) - 24;
  while (x > pic.width / 2 && grey(x)) x -= 1;
  return x < pic.width - 200 && x > pic.width / 2 ? x + 1 : null;
}

/** The file name over the form; for several files the words that say so, among other things there. */
function titleOf({ own, description }, top) {
  const above = own.filter((p) => p.y > top && p.y + p.h < description.y - 4);
  return above.some((p) => like(p.text, "multiple items selected", 5)) ? SEVERAL : joined(above, "");
}

/** A form whose fields were not all recognized: only the two buttons matter. */
function shortForm(save, submit, canSubmit) {
  const a = middle(save), b = middle(submit);
  return {
    title: "", description: "", category: "", imageType: "", commercial: false, keywords: [], typed: "",
    canSubmit, count: bracket(submit), places: { save: a, submit: b }, left: a.x - (b.x - a.x) / 2,
  };
}

/** The two buttons below the form stand side by side: "Save", and right of it "Submit". */
function buttonsOf(pic, pieces) {
  const bare = (p) => p.text.replace(/\s*[([{].*$/, ""), right = pieces.filter((p) => p.x > pic.width / 2);
  for (const save of right.filter((p) => bare(p).length < 6 && like(bare(p), "save", 1)).reverse()) {
    const submit = right.find((p) => p.x > save.x + save.w && Math.abs(p.y - save.y) < 12 && bare(p).length < 9 && like(bare(p), "submit"));
    if (submit !== undefined) return { save, submit };
  }
  return null;
}

function formOf(pic, pieces, top) {
  const { save, submit } = buttonsOf(pic, pieces) ?? {};
  if (submit === undefined) return null;
  const canSubmit = RED(pic.at(submit.x - 16, submit.y + submit.h / 2)) && RED(pic.at(submit.x + submit.w + 16, submit.y + submit.h / 2));
  const f = fieldsOf(pic, pieces, save);
  if (f === null) return shortForm(save, submit, canSubmit);
  const places = {
    save: middle(save), submit: middle(submit), description: fieldPlace(pic, f, f.description), category1: fieldPlace(pic, f, f.category, true), imageType: fieldPlace(pic, f, f.kind, true),
    keywords: fieldPlace(pic, f, f.keywords), commercial: f.commercial === undefined ? null : middle(f.commercial),
  };
  return {
    title: titleOf(f, top),
    description: joined(f.between(f.description, f.few)), category: joined(f.between(f.category, f.second)), imageType: joined(f.between(f.kind, f.usage)).toLowerCase(),
    commercial: f.commercial !== undefined && count(pic, f.commercial, BLUE) >= 12,
    keywords: wordsOf(f),
    typed: f.many === undefined ? "" : joined(f.between(f.keywords, f.many)),
    canSubmit, count: bracket(submit), places, left: f.left,
  };
}

/** A pop-up dims the page behind it; its own box stays white. */
function dialogOf(pic, pieces) {
  const strip = [0.25, 0.35, 0.45, 0.55, 0.65].map((part) => light(pic.at(pic.width * part, 4)));
  if (strip.some((l) => l < 60 || l > 215) || Math.max(...strip) - Math.min(...strip) > 6) return null;
  let [x1, y1, x2, y2] = [Infinity, Infinity, 0, 0];
  for (let y = 0; y < pic.height; y += 6) for (let x = 0; x < pic.width; x += 6) {
    if (light(pic.at(x, y)) > 245) { x1 = Math.min(x1, x); x2 = Math.max(x2, x); y1 = Math.min(y1, y); y2 = Math.max(y2, y); }
  }
  const inside = pieces.filter((p) => p.x >= x1 && p.x + p.w <= x2 + 6 && p.y >= y1 && p.y + p.h <= y2 + 6);
  return { text: joined(inside).slice(0, 400) || "a question without a text this program can read", buttons: [] };
}

/** "Images (5)"; where only the tab's own number can be read, that one, unless videos are counted in it. */
function imagesOf(pieces, tab, images) {
  const videos = pieces.find((p) => like(p.text, "videos", 1));
  return bracket(images) ?? ((bracket(videos) ?? 0) === 0 ? bracket(tab) : null);
}

/** The button "Select page" in the dark bar over the tabs; "Deselect page" and "Select Ready to Submit" are others. */
function pageButton(pieces, tab) {
  const button = pieces.find((p) => p.y < tab.y && distance(fold(p.text), fold("select page"), 1) <= 1);
  return button === undefined ? null : middle(button);
}

/** Everything the picture shows; `top` = below the row of tabs. */
export function seePage(pic) {
  const pieces = piecesOf(pic.lines);
  const tab = pieces.find((p) => like(p.text, "not submitted", 3)), images = pieces.find((p) => p.x < pic.width / 2 && p.text.split(" ").some((word) => like(word, "images", 1)));
  const menu = pieces.filter((p) => p.x < 90 && /^(?:home|ea\w{1,3}ings|portf\w+|insights)$/i.test(p.text)).length;
  const dialog = dialogOf(pic, pieces);
  if (tab === undefined) return { onTab: false, top: 0, menu: menu >= 2, cut: null, pieces, dialog, images: null, pending: null, of: 1, next: null, selectPage: null, cards: [], form: null };
  const top = tab.y + tab.h + 8, cut = panelEdge(pic, Math.round(tab.y + 40));
  const form = formOf(pic, pieces, top), review = pieces.find((p) => Math.abs(p.y - tab.y) < 12 && like(p.text, "pending", 1));
  const of = pieces.find((p) => /^[o0]f\s*\S+$/i.test(p.text) && p.y > top);
  return {
    onTab: true, top, menu: true, cut, pieces, dialog, images: imagesOf(pieces, tab, images), pending: bracket(review), of: digits(of?.text.slice(2) ?? "") ?? 1,
    selectPage: pageButton(pieces, tab), next: of === undefined ? null : { x: Math.round(of.x - 27), y: Math.round(of.y + of.h / 2) },
    cards: cardsOf(pic, pieces, top + 90, cut ?? (form === null ? pic.width : form.left - 20)), form,
  };
}
