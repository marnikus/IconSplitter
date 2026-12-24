// cards.mjs — the same file in two pictures of the page. A whole name says it at once; else
// the cut name and the small picture together. The full name is learned once, from the title over the form after a click on the picture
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

/** A picture that is still loading is one colour (the last point: the first ones are left out). */
const isBlank = (print) => print.every((v) => v === 0 || Math.abs(v - print.at(-1)) < 4);

/** The same file by the app's name for it. */
const byName = (free, { name }) => (name === null ? undefined : free.find((e) => e.name === name));
/** The one that looks most alike, unless its name is another one. */
const byLook = (free, { card, text, name }) => free
  .filter((e) => (name === null || e.name === null) && sameText(e.text, text)).map((e) => ({ e, d: apart(e.print, card.print) }))
  // Icons of one kind can look all but the same: every letter that differs counts, too.
  .filter(({ d }) => d < SAME_PICTURE).map(({ e, d }) => ({ e, d: d + distance(e.text, text, 3) })).sort((a, b) => a.d - b.d)[0]?.e;
/** The very same picture, point for point, whatever was read of the name: `0010-salt-sh..0010-salt-sh....eps`. */
const byPicture = (free, { card, name }) => (isBlank(card.print) ? undefined : free.find((e) => (name === null || e.name === null) && apart(e.print, card.print) < 1));
/** While its picture still loads: by a name no other card has. */
const byText = (free, { text, texts }) => {
  const same = text.length >= ENOUGH && texts.filter((t) => t === text).length === 1 ? free.filter((e) => e.text === text) : [];
  return same.length === 1 ? same[0] : undefined;
};

export function createCardBook(known) {
  const book = [];
  /** The surest way for all cards first: one that was read badly takes only what is left. */
  const entriesOf = (cards, texts) => {
    const found = cards.map(() => undefined), used = new Set();
    for (const way of [byName, byLook, byPicture, byText]) cards.forEach((card, i) => {
      if (found[i] !== undefined) return;
      found[i] = way(book.filter((e) => !used.has(e)), { card, text: texts[i], texts, name: nameOfCard(card.text, known) });
      if (found[i] !== undefined) used.add(found[i]);
    });
    return found;
  };
  return {
    /** The cards of one picture with their ids and, where it is certain, the app's name. */
    recognize(cards) {
      const texts = cards.map((card) => fold(card.text)), found = entriesOf(cards, texts);
      return cards.map((card, i) => {
        let entry = found[i];
        if (entry === undefined) { entry = { id: `card-${book.length + 1}`, text: texts[i], name: null }; book.push(entry); }
        entry.print = card.print;
        // Nonsense can be long as well: only a name that goes on where the known one ended is taken for more of it.
        if (texts[i].length > entry.text.length && sameText(entry.text, texts[i])) entry.text = texts[i];
        entry.name ??= nameOfCard(card.text, known);
        return { id: entry.id, name: entry.name ?? card.text, unsure: entry.name === null, picked: card.picked, attention: card.attention };
      });
    },
    learn(id, name) { const entry = book.find((e) => e.id === id); if (entry !== undefined) entry.name = name; },
  };
}
