// titles.mjs — a content title Adobe Stock can take. Its own page refuses a
// title over 200 characters (the red dot), so whole words leave from the end.

export const ADOBE_TITLE_MAX = 200;

/** Words that make no sense as the last word of a title. */
const JOINING = new Set(["a", "an", "and", "as", "at", "by", "for", "from", "in", "into", "of", "on", "or", "the", "to", "with", "&"]);

/** Whole code points only: an emoji is never cut in half. */
function hardCut(text, max) {
  let out = "";
  for (const char of text) {
    if (out.length + char.length > max) break;
    out += char;
  }
  return out;
}

/** Drops loose punctuation and joining words from the end; the text itself when nothing else is left. */
function tidyEnd(text) {
  let out = text;
  for (;;) {
    out = out.replace(/[\s,;:–—\-/|(&]+$/u, "");
    const cut = out.lastIndexOf(" ");
    if (cut < 0 || !JOINING.has(out.slice(cut + 1).toLowerCase())) break;
    out = out.slice(0, cut);
  }
  return out === "" || JOINING.has(out.toLowerCase()) ? text.trim() : out;
}

/** The title with as many of its words as fit `max`; unchanged when it already fits. */
export function shortenTitle(title, max = ADOBE_TITLE_MAX) {
  const text = String(title ?? "");
  if (text.length <= max) return text;
  const words = text.trim().split(/\s+/);
  let out = "";
  for (const word of words) {
    const next = out === "" ? word : `${out} ${word}`;
    if (next.length > max) break;
    out = next;
  }
  return out === "" ? hardCut(text.trim(), max) : tidyEnd(out);
}
