// tags.mjs — the keywords in Creative Market's product editor. Its field "Search tags" only
// finds tags the site has, so a tag is looked for and pressed in the list, never written as
// HTML: the page sends what it remembers, not what is drawn (user, 2026-12-26: "the tags are
// added one by one, but probably can be added … as ready wrapped elements"). To be quick, a
// tag the open list already shows is pressed at once, and the rest is searched inside the page
// without a keyboard, several per call.
/* global document, MouseEvent */

/**
 * Adds these keywords; answers what became of each: added, unknown to the site, or left because no more go in.
 * `slowest` = the longest the site needed to show a tag so far (null = not known yet, then `ms` is waited);
 * `open` = whether the open list shows tags before anything is searched (null = not known yet).
 */
export async function addTags(kit, { tags, ms, slowest = null, open = null }) {
  const box = kit.q("section.product-tags"), field = kit.q(".searchable-multiselect__input", box ?? undefined);
  const out = { added: [], unknown: [], left: [], slowest, open, field: box !== null && field !== null };
  if (!out.field) return out;
  const pause = (time) => new Promise((resolve) => { setTimeout(resolve, time); });
  /** "icon" and "icons" are the same tag for a buyer. */
  const root = (text) => kit.plain(text).replace(/(?<=[^s]{2})s$/, "");
  const items = () => kit.all(".searchable-multiselect__item", box).filter((el) => kit.visible(el));
  const nameOf = (el) => kit.textOf(kit.q(".searchable-multiselect__item-left", el) ?? el);
  const find = (tag) => items().find((el) => kit.plain(nameOf(el)) === kit.plain(tag)) ?? items().find((el) => root(nameOf(el)) === root(tag));
  const picked = (el) => /--selected/.test(el.getAttribute("class") ?? "");
  /** Chosen: marked in the list, or named somewhere else in the section. */
  const isIn = (name) => items().some((el) => picked(el) && kit.plain(nameOf(el)) === kit.plain(name))
    || kit.all("*", box).some((el) => el.closest(".searchable-multiselect") === null && el.children.length === 0 && kit.plain(kit.textOf(el)) === kit.plain(name));
  const until = async (test, time) => {
    for (const end = Date.now() + time; Date.now() < end;) { if (test()) return true; await pause(20); }
    return test();
  };
  const put = async (tag, el) => {
    const name = nameOf(el);
    if (!picked(el) && !isIn(name)) {
      el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      kit.press(el);
      if (!await until(() => isIn(name), ms)) return false;
    }
    out.added.push(tag);
    return true;
  };
  /** The list answers after a moment, and may say "No results." before it does: how long to wait is learnt from the tags it had. */
  const search = async (tag) => {
    // A page behind another window (the plugin's may be) has clocks that tick once a second: what was learnt is not true there.
    const began = Date.now(), patience = out.slowest === null || document.hidden ? ms : Math.min(ms, Math.max(ms / 4, out.slowest * 2));
    kit.type(field, tag);
    if (!await until(() => find(tag) !== undefined, patience)) return undefined;
    out.slowest = Math.max(out.slowest ?? 0, Date.now() - began);
    return find(tag);
  };
  field.focus();
  field.click();
  if (open !== false) out.open = await until(() => items().length > 0, ms / 4);
  for (const [i, tag] of tags.entries()) {
    const el = find(tag) ?? await search(tag);
    if (el === undefined) { out.unknown.push(tag); continue; }
    if (!await put(tag, el)) { out.left = tags.slice(i); break; }
  }
  kit.type(field, "");
  field.blur();
  return out;
}
