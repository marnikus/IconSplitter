// cards.mjs — the same file in two pictures of the page. A whole name says it at once; else its
// place in the same list, or the cut name and the small picture together. The full name is learned once, from the title over the form after a click on the picture
// (user, 2026-12-23: "to see full name … click on the image first"), and kept.

import { distance, fold, nameOfCard } from "./names.mjs";

/** Mean difference of two small pictures, 0 to 255. */
const apart = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
/** The same picture a pixel further looks a little different; two pictures look very different. */
const SAME_PICTURE = 14;
/** A name of fewer letters was read only in part: it decides nothing. */
const ENOUGH = 8;

/** So many letters are the same from one end on. */
const run = (a, b) => { let n = 0; while (n < a.length && a[n] === b[n]) n += 1; return n; };
const turned = (text) => [...text].reverse().join("");
/** Is `a` the name `b` without a piece from its middle? */
const lacks = (a, b) => run(a, b) + run(turned(a), turned(b)) >= a.length;
/** Of a name the recognizer sometimes reads only a part: its start, its end, or both without the middle. */
const sameText = (a, b) => Math.min(a.length, b.length) < ENOUGH || a.includes(b) || b.includes(a) || lacks(a, b) || lacks(b, a) || distance(a, b, 3) <= 3;

/** A picture that is still loading is all but one colour (the last point: the first ones are left out). */
const isBlank = (print) => print.every((v) => v === 0 || Math.abs(v - print.at(-1)) < 9);

/** The same file by the app's name for it. */
const byName = (free, { name }) => (name === null ? undefined : free.find((e) => e.name === name));
/** The one at the same place of the same list: its name or its picture may be read badly, or be missing yet, not both. */
const byPlace = (free, { place, card, text, name }) => {
  if (place === undefined || !free.includes(place) || (name !== null && place.name !== null)) return undefined;
  const loading = isBlank(place.print) || isBlank(card.print), d = apart(place.print, card.print);
  return (sameText(place.text, text) ? loading || d < SAME_PICTURE : !loading && d < SAME_PICTURE / 2) ? place : undefined;
};
/** The one that looks most alike, unless its name is another one; `least` = so many letters must be known of both names. */
const byLook = (least) => (free, { card, text, name }) => free
  .filter((e) => Math.min(e.text.length, text.length) >= least && (name === null || e.name === null) && sameText(e.text, text)).map((e) => ({ e, d: apart(e.print, card.print) }))
  // Icons of one kind can look all but the same: every letter that differs counts, too.
  .filter(({ d }) => d < SAME_PICTURE).map(({ e, d }) => ({ e, d: d + distance(e.text, text, 3) })).sort((a, b) => a.d - b.d)[0]?.e;
/** The very same picture, point for point, whatever was read of the name: `0010-salt-sh..0010-salt-sh....eps`. */
const byPicture = (free, { card, name }) => (isBlank(card.print) ? undefined : free.find((e) => (name === null || e.name === null) && apart(e.print, card.print) < 1));
/** While its picture still loads: by a name no other card has. */
const byText = (free, { text, texts }) => {
  const same = text.length >= ENOUGH && texts.filter((t) => t === text).length === 1 ? free.filter((e) => e.text === text) : [];
  return same.length === 1 ? same[0] : undefined;
};
/** The surest way first, for all cards: one that was read badly takes only what is left. */
const WAYS = [byName, byPlace, byLook(ENOUGH), byPicture, byText, byLook(0)];

/** Most names stand where they stood: the same list. Its pictures come later than its names, and all at once. */
const isSameList = (last, texts) => last !== undefined && texts.filter((t, i) => t.length >= ENOUGH && last[i].text === t).length * 2 > texts.length;

export function createCardBook(known) {
  const book = [], lists = new Map(); // the last list of each length
  const entriesOf = (cards, texts) => {
    const last = lists.get(cards.length), same = isSameList(last, texts);
    const found = cards.map(() => undefined), used = new Set();
    for (const way of WAYS) cards.forEach((card, i) => {
      if (found[i] !== undefined) return;
      found[i] = way(book.filter((e) => !used.has(e)), { card, text: texts[i], texts, name: nameOfCard(card.text, known), place: same ? last[i] : undefined });
      if (found[i] !== undefined) used.add(found[i]);
    });
    return found;
  };
  return {
    /** The cards of one picture with their ids and, where it is certain, the app's name. `half` = too little is known of its name. */
    recognize(cards) {
      const texts = cards.map((card) => fold(card.text)), found = entriesOf(cards, texts);
      const entries = cards.map((card, i) => {
        let entry = found[i];
        if (entry === undefined) { entry = { id: `card-${book.length + 1}`, text: texts[i], shown: card.text, name: null }; book.push(entry); }
        entry.print = card.print;
        // Nonsense can be long as well: only a name that goes on where the known one ended is taken for more of it.
        if (texts[i].length > entry.text.length && sameText(entry.text, texts[i])) Object.assign(entry, { text: texts[i], shown: card.text });
        entry.name ??= nameOfCard(card.text, known);
        return entry;
      });
      lists.set(cards.length, entries);
      return entries.map(({ id, name, shown, text }, i) => ({ id, name: name ?? shown, unsure: name === null, half: name === null && text.length < ENOUGH, picked: cards[i].picked, attention: cards[i].attention }));
    },
    learn(id, name) { const entry = book.find((e) => e.id === id); if (entry !== undefined) entry.name = name; },
  };
}
