// sight.mjs — "vision submission" (user, 2026-12-23: "using only vision and mouse
// clicking … by recognition process of opened web page"): the page as flow.mjs wants it,
// read from pictures and worked with a mouse and a keyboard. The flow, its checks and its
// stops are the same as with the page's own fields (page.mjs); nothing is read from the
// page's code. What the browser is asked beside the picture: the address, and the page's size.

import { SIZES } from "../webdriver/eyes.mjs";
import { StopRun } from "../webdriver/waits.mjs";
import { createCardBook } from "./cards.mjs";
import { distance, fold, isWhole, knownNames, nameOfTitle } from "./names.mjs";
import { seePage, SEVERAL } from "./seen.mjs";

/** A picture in which the page is half built is looked at again, so often and after so long. */
const LOOKS = 12;
const LOOK_MS = 250;
/** A page that cannot be made out for so long is given up: looking on would only disturb the person. */
const BLIND_MS = 60_000;
/** The tab's name may be missed on a picture; so often in a row it is really another page. */
const GONE = 3;
const HINT = " — start again with “Page code”, which needs no pictures";
/** What is known of a page that is not looked at. */
const NOTHING = Object.freeze({ onTab: false, top: 0, menu: false, pieces: [], dialog: null, images: null, pending: null, of: 1, next: null, selectPage: null, cards: [], form: null });
const plain = (text) => text.replace(/\s/g, "");
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** The field "Image type" as the page's own value says it. */
const kindOf = (text) => (distance(fold(text), fold("illustration"), 2) <= 2 ? "illustration" : text);

/** The page number stands alone in a small box and is too short to be read: it is told by its look. */
function pageMark(pic, next) {
  if (next === null) return "";
  let mark = "";
  for (let y = -9; y <= 9; y += 2) for (let x = -62; x <= -38; x += 2) mark += pic.at(next.x + x, next.y + y)[0] < 140 ? "1" : "0";
  return mark;
}

/** The seeing half: `read()` → what the page shows now; `s` = the last picture and what was recognized on it. */
function watch(tab, names, origin) {
  const { eyes, hands, stage } = tab;
  const known = knownNames(names), book = createCardBook(known);
  const s = { pic: null, seen: null, reading: null, n: 1, mark: null, turning: false, before: [], tried: null, size: null, short: null, way: 0, half: 0, grown: null, blind: null, gone: 0, lost: 0, corner: false, titles: new Set(), halves: new Set() };

  const cardsIn = (seen) => {
    const cards = book.recognize(seen.cards);
    const picked = cards.filter((c) => c.picked), title = seen.form?.title ?? "";
    if (picked.length !== 1 || !isWhole(title)) return cards;
    const name = nameOfTitle(title, known) ?? plain(title);
    if (picked[0].unsure) book.learn(picked[0].id, name);
    return cards.map((c) => (c === picked[0] && c.unsure ? { ...c, name, unsure: false } : c));
  };
  const formIn = (form) => {
    if (form === null) return null;
    const { description, category, commercial, keywords, typed, canSubmit, count, title, imageType } = form;
    return { description, category, commercial, keywords, typed, canSubmit, count, title: plain(nameOfTitle(title, known) ?? title), imageType: kindOf(imageType), errors: "" };
  };
  const pageIn = (pic, seen) => {
    const mark = pageMark(pic, seen.next);
    if (s.turning && mark !== s.mark && mark !== "") { s.n += 1; s.turning = false; }
    if (!s.turning && mark !== "") s.mark = mark;
    return { n: s.n, of: Math.max(seen.of, s.n) };
  };
  const readingOf = (pic, seen, url) => ({
    origin: url.origin, path: url.pathname, onSite: url.origin === origin, signIn: false, signedIn: seen.onTab, home: !seen.onTab && seen.menu,
    onTab: seen.onTab, lang: null, images: seen.images, pending: seen.pending, page: pageIn(pic, seen), cards: seen.onTab ? cardsIn(seen) : [], form: formIn(seen.form),
    selectPage: seen.selectPage !== null, dialog: seen.dialog, notice: "",
  });
  /** Every file must be found: a missed one would be taken for a sent one. Full pages hold equally many. */
  const whole = ({ onTab, dialog, images, page: { n, of }, cards: { length: found } }) => {
    if (!onTab || dialog !== null) return true;
    if (images === null) return false;
    if (n === 1 && of > 1) s.size = found;
    const all = of === 1 ? images : n < of ? s.size : images - (of - 1) * s.size;
    const good = found === all && (of === 1 || (Math.ceil(images / found) === of || n > 1));
    s.short = good ? null : `the program recognized ${found} of ${all} files on the picture of the page`;
    return good;
  };

  /** A title that is none of the app's files is believed only when it was seen before; a part of one never. */
  const isStrange = (title) => {
    if (title === "" || title === SEVERAL || s.titles.has(title) || known.some((k) => plain(k.name) === title)) return false;
    if (isWhole(title)) s.titles.add(title);
    return true;
  };

  /** Of a file's name too little was read. It is looked at again once, at another size: among many files one is always read badly. */
  const isHalf = (cards) => {
    const news = cards.filter((c) => c.half && !s.halves.has(c.id));
    for (const card of news) s.halves.add(card.id);
    return news.length > 0;
  };

  /** The robot needs a page on which everything shows at once; the person, asked something, one of the window's size. */
  const resized = async ({ onTab, dialog }) => {
    if (dialog !== null) return stage.normal();
    s.gone = onTab ? 0 : s.gone + 1;
    if (onTab) return stage.fit();
    await hands.up(); // it is the person's window too: they may have scrolled it
    if (s.gone < GONE || !await stage.normal()) return false;
    s.lost += 1;
    return true;
  };
  /** Files are cut off below: a higher page shows them. When it did not show more, a file was missed, not cut off. */
  const grown = async ({ cards: { length: found } }) => {
    if (s.short === null || found === 0 || found === s.grown) return false;
    s.grown = found;
    return stage.grow();
  };
  const giveUp = () => new StopRun("page", `vision could not make out the page “Not submitted”: ${s.short ?? "it looked different every time"}${HINT}`);

  const lookOnce = async () => {
    const url = new URL(await tab.address());
    // The sign-in is the person's: no picture is taken of it, the address says enough.
    if (url.origin !== origin || url.pathname.includes("/login")) {
      await stage.normal();
      Object.assign(s, { pic: null, seen: null, reading: readingOf(null, NOTHING, url) });
      return s.reading;
    }
    const pic = await eyes.look(s.seen?.cut ?? null, SIZES[s.way % SIZES.length]);
    if (pic === s.pic && s.seen?.onTab && s.reading?.path === url.pathname) return s.reading;
    const seen = seePage(pic);
    if (await resized(seen)) return null;
    Object.assign(s, { pic, seen, reading: readingOf(pic, seen, url) });
    return s.reading;
  };
  /** Something should be on the picture and was not read: the recognizer gets the next one in another size, and keeps the one that helps. */
  const missed = async ({ onTab, dialog, cards, images }) => {
    const form = s.seen?.form?.places.category1 !== undefined;
    const half = dialog === null && !form && cards.some((c) => c.picked);
    s.half = half ? s.half + 1 : 0;
    if (half || (dialog === null && (!onTab || images === null || (s.short !== null && cards.length > 0)))) s.way += 1;
    // No size shows the whole form: its end is further down.
    return s.half === SIZES.length + 1 ? stage.grow() : false;
  };
  const read = async () => {
    let doubts = 0;
    for (let i = 0; i < LOOKS; i += 1) {
      const reading = await lookOnce(), all = reading !== null && whole(reading);
      const doubt = all && (isStrange(reading.form?.title ?? "") || isHalf(reading.cards));
      if (reading !== null) await missed(reading);
      if (doubt) { doubts += 1; s.way += 1; }
      // A name that no size makes readable: the file keeps what was read, and what needs the whole one is not done.
      if (all && (!doubt || doubts > SIZES.length)) { s.blind = null; return reading; }
      s.blind ??= Date.now();
      if (s.lost >= GONE) throw giveUp();
      if (reading === null || !await grown(reading)) await pause(tab.lookMs ?? LOOK_MS);
    }
    if (Date.now() - s.blind >= (tab.blindMs ?? BLIND_MS)) throw giveUp();
    return null;
  };
  return { read, lookOnce, s };
}

/** `tab` = { eyes, hands, stage, address(), go(), lookMs?, blindMs? } of one browser tab; `names` = the app's file names. */
export function sightPage(tab, names, origin) {
  const { eyes, hands, stage } = tab, { read, lookOnce, s } = watch(tab, names, origin);
  /** The one way to click. "Delete" stands above the tabs: nothing there but "Select page", and nothing near that word, is ever pressed. */
  const press = async (place, options) => {
    if (place === null || place === undefined) return false;
    const danger = s.seen.pieces.some((p) => distance(fold(p.text), fold("delete"), 2) <= 2 && Math.abs(p.x + p.w / 2 - place.x) < 60 && Math.abs(p.y - place.y) < 45);
    if (danger) throw new Error("the place to click is next to “Delete”");
    if (place.y < s.seen.top && place !== s.seen.selectPage) throw new Error("the place to click is above the list of files");
    await hands.click(place, options);
    await hands.away();
    return true;
  };
  const placeOf = (what) => s.seen?.form?.places[what] ?? null;
  const showsFile = (name) => s.reading?.form?.title === plain(name);
  const fresh = () => s.seen.pieces.filter((p) => !s.before.some((b) => b.text === p.text && Math.abs(b.x - p.x) < 8 && Math.abs(b.y - p.y) < 8));

  return {
    read, tries: 2, again: () => { s.way += 1; }, why: () => (s.short === null ? null : `${s.short}${HINT}`),
    open: async () => { await tab.go(); Object.assign(s, { pic: null, grown: null, reading: null, seen: null, n: 1, mark: null, turning: false, tried: null }); },
    nextPage: async () => { s.turning = await press(s.seen?.next); return s.turning; },
    selectPage: () => press(s.seen?.selectPage),
    /** A click on the picture chooses this file alone and shows its form, with the full name. */
    only: (id) => {
      const i = s.reading?.cards.findIndex((c) => c.id === id) ?? -1;
      return i < 0 || s.corner ? Promise.resolve(false) : press(s.seen.cards[i].place);
    },
    /** The first picture, then Shift and the last one: everything between them (the page's own tip). */
    all: async () => {
      const { cards } = s.seen;
      return !s.corner && await press(cards[0].place) && press(cards.at(-1).place, { shift: true });
    },
    /** Ctrl and a click on the picture, or a click on the corner, where the tick box is: the one that worked last, then the other. */
    toggle: async (id) => {
      const i = s.reading.cards.findIndex((c) => c.id === id);
      if (i < 0) return false;
      const mine = `${id} ${s.reading.cards[i].picked}`;
      if (s.tried === mine) s.corner = !s.corner;
      s.tried = mine;
      return s.corner ? press(s.seen.cards[i].corner) : press(s.seen.cards[i].place, { ctrl: true });
    },
    setDescription: async (name, text) => {
      if (!showsFile(name) || !await press(placeOf("description"))) return false;
      await hands.write(text);
      await hands.press("Tab");
      return true;
    },
    typeKeywords: async (name, text) => {
      if (!showsFile(name) || !await press(placeOf("keywords"))) return false;
      await hands.write(text);
      return true;
    },
    enterKeywords: () => hands.press("Enter"),
    openChoices: (field) => { s.before = s.seen.pieces; return press(placeOf(field)); },
    choices: async () => {
      await lookOnce();
      const names = fresh().map((p) => p.text);
      return names.length === 0 ? null : names;
    },
    pick: async (name) => {
      const wanted = fold(name);
      const found = fresh().map((p) => ({ p, d: distance(fold(p.text), wanted, 1) })).filter(({ d }) => d <= (wanted.length > 5 ? 1 : 0)).sort((a, b) => a.d - b.d)[0];
      return found === undefined ? false : press({ x: found.p.x + found.p.w / 2, y: found.p.y + found.p.h / 2 });
    },
    closeChoices: () => hands.press("Escape"),
    commercial: () => press(placeOf("commercial")),
    save: () => press(placeOf("save")),
    /** The one press that sends: only while exactly these files are seen as ticked. */
    submit: async (ids) => {
      const now = await read(), picked = (now?.cards ?? []).filter((c) => c.picked).map((c) => c.id);
      if (picked.length !== ids.length || !ids.every((id) => picked.includes(id)) || now.form?.canSubmit !== true) return false;
      return press(placeOf("submit"));
    },
    rest: async () => { eyes.stop(); await stage.normal().catch(() => null); },
  };
}
