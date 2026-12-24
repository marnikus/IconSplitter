// steps.mjs — what the robot does INSIDE Shutterstock's contributor page (Portfolio →
// Not submitted). Each step is self-contained: it is shipped into the page together
// with `pageKit` (../webdriver/pagesteps.mjs). Handles are the page's own data-testid
// names, roles and form names; its class names are hashed. Taken from the page the user
// pasted on 2026-12-23, see docs/current/selectors/stock-upload-shutterstock-web.md.
/* global document, location, getComputedStyle, MouseEvent, Event */

/** Shared look-ups of the steps; runs in the page. */
export function pageKit() {
  const all = (sel, root = document) => [...root.querySelectorAll(sel)];
  const q = (sel, root = document) => root.querySelector(sel);
  const byT = (name, root = document) => root.querySelector(`[data-testid="${name}"]`);
  const textOf = (el) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
  const usable = (el) => el !== null && el !== undefined && el.disabled !== true && el.getAttribute("aria-disabled") !== "true";
  /** The number in brackets of "Images (12)"; null when there is none. */
  const countIn = (el) => { const found = /\(([\d.,\s]+)\)/.exec(textOf(el)); return found === null ? null : Number(found[1].replace(/\D/g, "")); };
  const cards = () => all('[data-testid="asset-card"]');
  const boxOf = (card) => q('[data-testid="asset-checkbox"] input', card);
  const nameOf = (card) => q('[data-testid^="card-media-"]', card)?.getAttribute("data-testid").slice("card-media-".length)
    ?? (boxOf(card)?.getAttribute("aria-label") ?? "").replace(/^select asset /, "");
  /** Shutterstock's number of the file, as its picture carries it; a file without a picture yet goes by its name. */
  const idOf = (card) => /pending_photos\/(\d+)\//.exec(q("img", card)?.getAttribute("src") ?? "")?.[1] ?? nameOf(card);
  /** Goes a file by this id? One without a picture went by its name until its number came. */
  const isCard = (card, id) => idOf(card) === id || nameOf(card) === id;
  /** "Select page" in the bar that shows once files are ticked. Once all are, the same button says "Deselect page". */
  const pageButton = () => all("button").find((el) => /^select page$/i.test(textOf(el)));
  const form = () => byT("editDialogForm");
  /** What stands over the form, without spaces: the file's name, or a sentence when several are ticked. */
  const heading = () => textOf(q('[data-testid="editInfo"] h3', form() ?? document)).replace(/\s/g, "");
  const isFor = (name) => heading() === name.replace(/\s/g, "");
  const words = () => q('[data-testid="keyword-input-text"] input');
  /** Sets a form value the way typing does, so the page's own handlers see it. */
  const setValue = (el, value) => {
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")?.set;
    el.focus();
    if (setter) setter.call(el, value); else el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };
  /** One press as a keyboard makes it: a page may listen to any of its three events, by name or by number. */
  const key = (el, name) => {
    const code = name === "Enter" ? 13 : 27;
    for (const type of name === "Enter" ? ["keydown", "keypress", "keyup"] : ["keydown", "keyup"]) {
      el.dispatchEvent(new KeyboardEvent(type, { key: name, code: name, keyCode: code, which: code, bubbles: true, cancelable: true }));
    }
  };
  const same = (a, b) => a.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "") === b.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  return { all, q, byT, textOf, usable, countIn, cards, boxOf, nameOf, idOf, isCard, pageButton, form, heading, isFor, words, setValue, key, same };
}

/** The form on the right: what the ticked file says; with several files only its buttons count. */
function readForm(kit) {
  const form = kit.form();
  if (form === null) return null;
  const submit = kit.byT("edit-dialog-submit-button");
  return {
    title: kit.heading(),
    description: kit.q('textarea[name="description"]', form)?.value ?? "",
    category: kit.q('input[name="category1"]', form)?.value ?? "",
    imageType: kit.q('input[name="imageType"]', form)?.value ?? "",
    commercial: kit.byT("button-commercial")?.getAttribute("aria-pressed") === "true",
    keywords: kit.all('[data-testid^="selected-keyword-"]', form).map((el) => el.getAttribute("data-testid").slice("selected-keyword-".length)),
    typed: kit.words()?.value ?? "",
    canSubmit: kit.usable(submit), count: kit.countIn(submit),
    errors: kit.all(".MuiFormHelperText-root.Mui-error", form).map(kit.textOf).filter((t) => t !== "").join(" · ").slice(0, 200),
  };
}

/** A pop-up of the page that is not the form itself: something is asked that the robot does not know. */
function readDialog(kit) {
  const shown = kit.all('.MuiDialog-root [role="dialog"], .MuiDialog-root [role="alertdialog"]')
    .find((el) => el.querySelector('[data-testid="editDialogForm"]') === null && getComputedStyle(el).visibility !== "hidden");
  if (shown === undefined) return null;
  const buttons = kit.all("button", shown).map((el) => ({ text: kit.textOf(el).slice(0, 60), handle: el.getAttribute("data-testid") ?? "" }));
  const words = shown.cloneNode(true);
  for (const button of kit.all("button", words)) button.remove();
  for (const el of kit.all("*", words)) el.append(" "); // a title and its text are two words, not one
  return { text: kit.textOf(words).slice(0, 400), buttons: buttons.slice(0, 8) };
}

/** The helpers `readPage` calls by name; they are shipped along. */
export const READ_HELPERS = [readForm, readDialog];

/** Everything the flow needs to know about the page, in one reading. */
export function readPage(kit) {
  const pages = kit.byT("table-pagination");
  return {
    origin: String(location.origin), path: String(location.pathname), signIn: false,
    signedIn: kit.byT("tab-not_submitted") !== null, home: kit.byT("UserIcon") !== null,
    onTab: kit.byT("asset-grid-not_submitted") !== null && kit.byT("tab-not_submitted")?.getAttribute("aria-selected") === "true",
    lang: kit.byT("select_language")?.value ?? null,
    images: kit.countIn(kit.byT("media-type-photo-button")), pending: kit.countIn(kit.byT("tab-pending")),
    page: { n: Number(kit.textOf(kit.q(":scope > div", pages ?? document.createElement("i")))) || 1, of: Number(/\d+/.exec(kit.textOf(kit.byT("pagination-countTotal")))?.[0] ?? 1) },
    cards: kit.cards().map((card) => ({
      id: kit.idOf(card), name: kit.nameOf(card), picked: card.getAttribute("aria-checked") === "true", attention: /needs attention/i.test(kit.textOf(card)),
    })),
    selectPage: kit.usable(kit.pageButton()), form: readForm(kit), dialog: readDialog(kit),
    notice: kit.all(".MuiSnackbar-root, .MuiAlert-root").map(kit.textOf).join(" · ").slice(0, 200),
  };
}

/** Ticks or unticks one file. */
export function toggleCard(kit, id) {
  const box = kit.boxOf(kit.cards().find((card) => kit.isCard(card, id)) ?? document.createElement("i"));
  if (!kit.usable(box)) return false;
  box.click();
  return true;
}

/** Ticks every file of the page at once. */
export function pressSelectPage(kit) {
  const button = kit.pageButton();
  if (!kit.usable(button)) return false;
  button.click();
  return true;
}

export function pressNextPage(kit) {
  const button = kit.q('[data-testid="table-pagination"] button[aria-label="next page"]');
  if (!kit.usable(button)) return false;
  button.click();
  return true;
}

/** Writes the description of ONE file: refused unless the form shows exactly that file. */
export function setDescription(kit, arg) {
  const box = kit.q('textarea[name="description"]');
  if (!kit.isFor(arg.name) || !kit.usable(box)) return false;
  kit.setValue(box, arg.text);
  box.blur();
  return true;
}

/** Types into the keyword field of ONE file. */
export function typeKeywords(kit, arg) {
  const box = kit.words();
  if (!kit.isFor(arg.name) || !kit.usable(box)) return false;
  kit.setValue(box, arg.text);
  return true;
}

export function enterKeywords(kit) {
  const box = kit.words();
  if (!kit.usable(box)) return false;
  kit.key(box, "Enter");
  return true;
}

/** Opens a choice list of the form. It opens on the mouse going down, not on a click. */
export function openChoices(kit, field) {
  const opener = kit.q(`[data-testid="${field}"] [role="button"], [data-testid="${field}"] [role="combobox"]`, kit.form() ?? document);
  if (opener === null) return false;
  opener.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
  return true;
}

/** The names in the open list, null while none is open. */
export function readChoices(kit) {
  const list = kit.q('[role="listbox"]');
  return list === null ? null : kit.all('[role="option"]', list).map(kit.textOf);
}

export function pickChoice(kit, name) {
  const option = kit.all('[role="listbox"] [role="option"]').find((el) => kit.same(kit.textOf(el), name));
  if (option === undefined) return false;
  option.click();
  return true;
}

export function closeChoices(kit) {
  const list = kit.q('[role="listbox"]');
  if (list !== null) kit.key(list, "Escape");
  return true;
}

export function pressCommercial(kit) {
  const button = kit.byT("button-commercial");
  if (!kit.usable(button)) return false;
  button.click();
  return true;
}

export function pressSave(kit) {
  const button = kit.byT("edit-dialog-save-button");
  if (!kit.usable(button)) return false;
  button.click();
  return true;
}

/** The one press that sends: refused unless exactly these files are ticked. */
export function pressSubmit(kit, ids) {
  const picked = kit.cards().filter((card) => card.getAttribute("aria-checked") === "true");
  const button = kit.byT("edit-dialog-submit-button");
  if (picked.length !== ids.length || !ids.every((id) => picked.some((card) => kit.isCard(card, id))) || !kit.usable(button)) return false;
  button.click();
  return true;
}
