// names.mjs — which of the app's files a recognized name means. The recognizer mixes up
// letters that look alike (O and 0, l and 1) and loses signs and spaces, so names are
// compared without signs and with look-alikes made equal. Anything else must be the same:
// cone_03 is not cone_01, and wrong texts on a file would be worse than none.

const ALIKE = { o: "0", q: "0", i: "1", l: "1", "|": "1", "!": "1", s: "5", z: "2", b: "8", g: "9", rn: "m", vv: "w" };
/** Random batches put a number in front: `0007-`. One of its signs at least is read as a digit. */
const NUMBER = /^\s*(?=\D{0,3}\d)[\dOoIlSsBZ]{4}\s*[-–—]\s*/;

export const fold = (text) => text.toLowerCase().replace(/rn|vv|[oqil|!szbg]/g, (c) => ALIKE[c]).replace(/[^\p{L}\p{N}]/gu, "");

/** Letters to change to make `a` into `b`; stops counting above `most`. */
export function distance(a, b, most) {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let k = 1; k <= b.length; k += 1) next[k] = Math.min(row[k] + 1, next[k - 1] + 1, row[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1));
    if (Math.min(...next) > most) return most + 1;
    row = next;
  }
  return row[b.length];
}

/** The app's files, ready to be compared. */
export const knownNames = (names) => names.map((name) => ({ name, folded: fold(name) }));

/** A file's name ends with its kind; else only a part of it was read. */
export const isWhole = (text) => /(?:ep5|jpe?9|a1|5v9|pn9)$/.test(fold(text));

/** The one name of `known` that `text` means; null when there is none, or when two could be meant. */
function sameName(text, known) {
  const seen = fold(text), found = known.filter((k) => k.folded === seen);
  return found.length === 1 ? found[0].name : null;
}

/** A whole name, as it stands over the form. */
export const nameOfTitle = (text, known) => sameName(text, known) ?? sameName(text.replace(NUMBER, ""), known);

/** A card shows a long name cut (`0001-milk-an...ce_04_v1.eps`): that decides nothing, the title over its form does. */
export const nameOfCard = (text, known) => (/(?:\.\s*){2,}|…/.test(text) ? null : nameOfTitle(text, known));
