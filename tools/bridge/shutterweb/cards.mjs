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

/** Of a name the recognizer sometimes reads only a part. */
const sameText = (a, b) => Math.min(a.length, b.length) < ENOUGH || a.includes(b) || b.includes(a) || distance(a, b, 3) <= 3;

export function createCardBook(known) {
  const book = [];
  const byName = (free, name) => (name === null ? undefined : free.find((e) => e.name === name));
  /** The free entry that looks most alike, unless its name is another one. */
  const byLook = (free, card, text, name) => free
    .filter((e) => (name === null || e.name === null) && sameText(e.text, text)).map((e) => ({ e, d: apart(e.print, card.print) }))
    .filter(({ d }) => d < SAME_PICTURE).sort((a, b) => a.d - b.d)[0]?.e;
  /** While its picture still loads: by a name no other card has. */
  const byText = (free, text, texts) => {
    const same = text.length >= ENOUGH && texts.filter((t) => t === text).length === 1 ? free.filter((e) => e.text === text) : [];
    return same.length === 1 ? same[0] : undefined;
  };
  return {
    /** The cards of one picture with their ids and, where it is certain, the app's name. */
    recognize(cards) {
      const used = new Set(), texts = cards.map((card) => fold(card.text));
      return cards.map((card, i) => {
        const free = book.filter((e) => !used.has(e)), name = nameOfCard(card.text, known);
        let entry = byName(free, name) ?? byLook(free, card, texts[i], name) ?? byText(free, texts[i], texts);
        if (entry === undefined) { entry = { id: `card-${book.length + 1}`, text: texts[i], name: null }; book.push(entry); }
        used.add(entry);
        entry.print = card.print;
        if (texts[i].length > entry.text.length) entry.text = texts[i];
        entry.name ??= name;
        return { id: entry.id, name: entry.name ?? card.text, unsure: entry.name === null, picked: card.picked, attention: card.attention };
      });
    },
    learn(id, name) { const entry = book.find((e) => e.id === id); if (entry !== undefined) entry.name = name; },
  };
}
