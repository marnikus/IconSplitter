// steps.mjs — what the robot does INSIDE Creative Market's product editor ("Add a new
// product"). Each step is self-contained: it is shipped into the page together with
// `pageKit` (../webdriver/pagesteps.mjs). Handles are the page's own test marks and ids,
// taken from the page the user pasted on 2026-12-26, see
// docs/current/selectors/stock-upload-creative-market.md. The page keeps what is typed in
// its own memory: a field counts once it has heard the event, not when its HTML is changed.
/* global document, location, getComputedStyle, Event, ClipboardEvent, DataTransfer, HTMLInputElement, HTMLTextAreaElement */

/** Shared look-ups of the steps; runs in the page. */
export function pageKit() {
  const all = (sel, root = document) => [...root.querySelectorAll(sel)];
  const q = (sel, root = document) => root.querySelector(sel);
  const textOf = (el) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
  const plain = (text) => String(text ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  const usable = (el) => el !== null && el !== undefined && el.disabled !== true && el.getAttribute("aria-disabled") !== "true";
  const visible = (el) => { const look = getComputedStyle(el); return look.display !== "none" && look.visibility !== "hidden" && el.getAttribute("aria-hidden") !== "true"; };
  /** A sentence against what was filled in. The page's standing hints ("must be at least 10 words") and counters are none. */
  const complains = (text) => /\btoo (long|short|large|big|small|many|few)\b|\bplease wait\b/i.test(text);
  const press = (el) => { if (!usable(el)) return false; el.click(); return true; };
  /** Types into a field the way the page hears it. */
  const type = (field, value) => {
    const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    field.focus();
    Object.getOwnPropertyDescriptor(proto, "value").set.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const fill = (field, value) => {
    if (!usable(field)) return false;
    type(field, value);
    field.dispatchEvent(new Event("change", { bubbles: true }));
    field.blur();
    return true;
  };
  const select = (n) => q(`[data-testid="product-category-select-${n}"]`);
  const options = (n) => all(".multiselect__element .ui-select__option-label", select(n) ?? document.createElement("i"));
  const chosen = (n) => textOf(q(".ui-select__single-label", select(n) ?? document.createElement("i")));
  /** The price fields by the name of their licence. */
  const prices = () => all('input[id^="license-price-input-"]').map((field) => [textOf(q(`label[for="${field.id}"]`)), field]);
  const chips = (root) => all("button[aria-pressed]", root ?? document.createElement("i")).map((chip) => ({ chip, label: textOf(q(".ui-chip__label", chip) ?? chip), on: chip.getAttribute("aria-pressed") === "true" }));
  const properties = () => chips(q('[data-testid="product-properties-options"]'));
  /** The field of a chosen property that has a value ("Dimensions", "DPI"). */
  const valueOf = (name) => q(".property-type-vari__input", all(".selected-property").find((el) => plain(textOf(q(".selected-property__title", el))) === plain(name)) ?? document.createElement("i"));
  const editor = () => q("#product-description-editor .ProseMirror");
  return { all, q, textOf, plain, usable, visible, complains, press, type, fill, select, options, chosen, prices, chips, properties, valueOf, editor };
}

/**
 * A box in the column of the small pictures, as wide as they are, without one: the site still works on it. A single
 * picture is as wide as the place for files above it (a run stood still there, 2026-12-27): no column, no box.
 */
function hasEmptyBox(kit, zone, pictures) {
  const taken = pictures.map((el) => el.getBoundingClientRect()), [small] = [...taken].sort((a, b) => a.width - b.width);
  if (small === undefined || small.width > 240) return false;
  const near = (a, b) => Math.abs(a - b) <= 2;
  const apart = (a, b) => a.bottom <= b.top + 2 || a.top >= b.bottom - 2 || a.right <= b.left + 2 || a.left >= b.right - 2;
  return kit.all("*", zone).some((el) => {
    const box = el.getBoundingClientRect();
    return near(box.width, small.width) && near(box.left, small.left) && box.height >= 40 && kit.visible(el) && kit.q("input", el) === null && taken.every((other) => apart(box, other));
  });
}

/**
 * Pictures a person can see. The site shows an empty box while one is on its way, with its tools on it already (user's
 * pictures, 2026-12-27): neither a new box nor a small drawing (narrow, svg, data:) is a picture. One of them is shown
 * large as well, next to a row of small ones that may come later: what counts is how many have the same width.
 */
function readPictures(kit, zone) {
  const images = kit.all("img", zone).filter((el) => { const from = el.currentSrc || el.src; return from !== "" && !/^data:|\.svg(\?|$)/i.test(from); });
  const painted = kit.all("*", zone).filter((el) => el.matches("video, canvas") || /url\(/.test(getComputedStyle(el).backgroundImage));
  const seen = [...images.filter((el) => el.complete && el.naturalWidth > 0), ...painted]
    .filter((el) => el.getBoundingClientRect().width >= 60 && el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false);
  const widths = seen.map((el) => Math.round(el.getBoundingClientRect().width));
  return { pictures: Math.max(0, ...widths.map((width) => widths.filter((other) => other === width).length)), loading: images.some((el) => !el.complete) || hasEmptyBox(kit, zone, seen) };
}

/** Where files go: its words and pictures tell when one has arrived; there is no other sign the app knows. */
function readZone(kit, sel) {
  const input = kit.q(sel), zone = input?.closest("section") ?? null;
  if (zone === null) return null;
  const said = kit.textOf(zone);
  const { pictures, loading } = readPictures(kit, zone);
  return {
    mark: `${pictures} ${said}`.slice(0, 1500), pictures, listed: Math.max(0, ...[...said.matchAll(/\d+ of (\d+)/g)].map((m) => Number(m[1]))), busy: loading || /\d\s*%|uploading|processing/i.test(said) || kit.q('[role="progressbar"], progress', zone) !== null,
    wrong: /\b(error|failed|invalid|too (?:large|big|small)|not supported|try again)\b/i.test(said) ? said.slice(0, 200) : "",
  };
}

/** A pop-up over the editor: something is asked that the robot must not guess. */
function readDialog(kit) {
  const cookies = (el) => /cookie|consent|onetrust/i.test(`${el.id} ${el.getAttribute("class") ?? ""}`);
  const shown = kit.all('[role="dialog"], [role="alertdialog"], dialog[open]').find((el) => !cookies(el) && kit.visible(el) && kit.textOf(el) !== "");
  if (shown === undefined) return null;
  const buttons = kit.all("button", shown).map((el) => ({ text: kit.textOf(el).slice(0, 60), handle: el.getAttribute("data-testid") ?? el.getAttribute("data-cypress") ?? "" }));
  const words = shown.cloneNode(true);
  for (const button of kit.all("button", words)) button.remove();
  for (const el of kit.all("*", words)) el.append(" "); // a title and its text are two words, not one
  return { text: kit.textOf(words).slice(0, 400), buttons: buttons.slice(0, 8) };
}

/**
 * What the page complains about; the red marks of a form that is not filled in yet are not complaints. The mark can be on
 * a whole part of the form (seen live, 2026-12-27): then the sentence in it is the complaint, or else the end of its words.
 */
function readProblems(kit) {
  const shown = (els) => els.filter((el) => kit.visible(el) && kit.textOf(el) !== "");
  const said = shown(kit.all("section *").filter((el) => el.children.length === 0 && kit.complains(kit.textOf(el)))), marked = shown(kit.all('[class*="error" i], [role="alert"]'));
  const inner = marked.filter((el) => !said.some((one) => el.contains(one)) && !marked.some((other) => other !== el && el.contains(other)));
  return [...new Set([...said, ...inner].map((el) => kit.textOf(el).slice(-200)))].join(" · ").slice(0, 300);
}

/** What the page has against the title, e.g. "Product title is too long. (47 / 36 characters)" (user's picture, 2026-12-27). */
function readTitleNote(kit) {
  const field = kit.q('input[name="productTitle"]'), box = field?.closest("section")?.cloneNode(true) ?? null;
  if (box === null) return "";
  for (const el of kit.all("h2, input", box)) el.remove();
  const said = kit.textOf(box);
  return kit.complains(said) ? said.slice(0, 200) : "";
}

/** What the form says now, to be checked against what was meant. */
function readForm(kit) {
  const ai = kit.q('.generative-ai-check input[type="radio"]:checked');
  return {
    category: kit.chosen(0), subcategory: kit.chosen(1), options: [kit.options(0).map(kit.textOf), kit.options(1).map(kit.textOf)],
    title: kit.q('input[name="productTitle"]')?.value ?? null, titleNote: readTitleNote(kit), words: [...(kit.editor()?.childNodes ?? [])].map(kit.textOf).join(" ").split(" ").filter((word) => word !== "").length,
    ai: ai === null ? null : ai.value === "true", prices: Object.fromEntries(kit.prices().map(([name, field]) => [name, field.value.replace(/[^\d.]/g, "")])),
    properties: kit.properties().filter((c) => c.on).map((c) => c.label),
  };
}

/** The helpers `readPage` calls by name; they are shipped along. */
export const READ_HELPERS = [hasEmptyBox, readPictures, readZone, readDialog, readProblems, readTitleNote, readForm];

/** Everything the flow needs to know about the page, in one reading. */
export function readPage(kit) {
  const editor = kit.q("#ProductEditorApp") !== null, save = kit.q('[data-cypress="product-editor-save-button"]'), publish = kit.q('[data-cypress="product-editor-publish-button"]');
  const guest = kit.q('input[type="password"]') !== null || /\/(sign-?in|log-?in|register|join)/i.test(location.pathname);
  return {
    origin: String(location.origin), path: String(location.pathname), signIn: false, signedIn: editor, editor,
    home: !editor && !guest && kit.q('[data-testid="shop-options-menu"], a[href*="/account/dashboard"], a[href*="/account/products"]') !== null,
    locked: /disabled/.test(kit.select(0)?.getAttribute("class") ?? ""), form: editor ? readForm(kit) : null,
    sale: readZone(kit, '[data-testid="product-file-input"]'), gallery: readZone(kit, "#product-gallery-file-input-input"),
    can: { save: kit.usable(save), publish: kit.usable(publish) }, dialog: readDialog(kit), problems: readProblems(kit),
    notice: kit.all('[class*="toast" i], [class*="snackbar" i], [role="status"]').filter((el) => kit.visible(el)).map(kit.textOf).filter((text) => text !== "").join(" · ").slice(0, 200),
  };
}

/** How the place for pictures is built: tags, classes and sizes, no words and no addresses. For a repair, when one did not arrive. */
export function outlinePictures(kit) {
  const zone = kit.q("#product-gallery-file-input-input")?.closest("section") ?? null;
  if (zone === null) return "";
  return kit.all("*", zone).filter((el) => el.closest("svg") === null).map((el) => {
    const { left, top, width, height } = el.getBoundingClientRect(), [x, y, w, h] = [left, top, width, height].map(Math.round);
    const image = el.tagName === "IMG" ? ` ${el.complete ? "loaded" : "loading"} ${el.naturalWidth} ${(el.currentSrc || el.src).split(":")[0]}` : "";
    const painted = /url\(/.test(getComputedStyle(el).backgroundImage) ? " painted" : "";
    return `${el.tagName.toLowerCase()}.${el.getAttribute("class") ?? ""} ${w}x${h}@${x},${y}${image}${painted}`;
  }).join("\n").slice(0, 8000);
}

/** Brings the place of a file field into view: a page may load its pictures only there. */
export function showZone(kit, sel) {
  const zone = kit.q(sel)?.closest("section") ?? null;
  zone?.scrollIntoView?.({ block: "center" });
  return zone !== null;
}

/** Category (at 0) or subcategory (at 1). True when it is chosen already or was pressed. */
export function pickOption(kit, { at, name }) {
  if (kit.plain(kit.chosen(at)) === kit.plain(name)) return true;
  const option = kit.options(at).find((el) => kit.plain(kit.textOf(el)) === kit.plain(name));
  return option !== undefined && kit.press(option.closest(".multiselect__option") ?? option);
}

export function writeTitle(kit, title) { return kit.fill(kit.q('input[name="productTitle"]'), title); }

/** Opens "Customize search engine listing" when it is closed. */
export function openSeo(kit) {
  const toggle = kit.q("#product-seo-fields-toggle-button");
  return toggle?.getAttribute("aria-expanded") === "true" || kit.press(toggle);
}

export function writeSeo(kit, { title, description }) {
  return kit.fill(kit.q("#product-seo-page-title"), title) && kit.fill(kit.q("#product-seo-meta-description"), description);
}

/** The description goes in as a paste, one paragraph each: the editor takes that as typed text. Answers whether it did. */
export function pasteDescription(kit, paragraphs) {
  const editor = kit.editor();
  if (editor === null) return false;
  editor.focus();
  document.getSelection()?.selectAllChildren(editor);
  const safe = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const data = new DataTransfer();
  data.setData("text/plain", paragraphs.join("\n\n"));
  data.setData("text/html", paragraphs.map((text) => `<p>${safe(text)}</p>`).join(""));
  editor.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  return true;
}

/** Puts the cursor into the description, for text that has to be typed. */
export function focusDescription(kit) {
  const editor = kit.editor();
  editor?.focus();
  return editor !== null;
}

/** "Primarily created using generative AI tools?" */
export function answerAi(kit, yes) { return kit.press(kit.q(`.generative-ai-check input[type="radio"][value="${yes === true}"]`)); }

/** Prices by licence; answers the licences the page does not have. */
export function writePrices(kit, wanted) {
  const fields = new Map(kit.prices());
  return Object.entries(wanted).filter(([name, price]) => !kit.fill(fields.get(name) ?? null, String(price))).map(([name]) => name);
}

/** Switches these properties on and the others off; answers those the page does not have. */
export function chooseProperties(kit, names) {
  const wanted = names.map(kit.plain), chips = kit.properties();
  for (const { chip, label, on } of chips) if (on !== wanted.includes(kit.plain(label))) kit.press(chip);
  return names.filter((name) => !chips.some((c) => kit.plain(c.label) === kit.plain(name)));
}

/** The values of chosen properties; answers those without a field. */
export function writeValues(kit, values) {
  return Object.entries(values).filter(([name, value]) => !kit.fill(kit.valueOf(name), value)).map(([name]) => name);
}

/** Occasions whose name is one of the keywords ("wedding", "birthday"). */
export function chooseOccasions(kit, tags) {
  const wanted = new Set(tags.map(kit.plain));
  const fits = kit.all('[id^="metadata-panel-occ-"]').flatMap((panel) => kit.chips(panel)).filter((c) => !c.on && wanted.has(kit.plain(c.label)));
  return fits.filter((c) => kit.press(c.chip)).map((c) => c.label);
}

export function pressSave(kit) { return kit.press(kit.q('[data-cypress="product-editor-save-button"]')); }

export function pressPublish(kit) { return kit.press(kit.q('[data-cypress="product-editor-publish-button"]')); }
