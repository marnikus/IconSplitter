// steps.mjs — what the robot does INSIDE 123RF's contributor site (Manage Content and the
// pages behind "Upload content"). Each step is self-contained: it is shipped into the page
// together with `pageKit` (../webdriver/pagesteps.mjs). Handles are the page's own ids; its
// class names are hashed. Taken from the pages the user pasted on 2026-12-26, see
// docs/current/selectors/stock-upload-123rf-web.md. Every press refuses on another page.
/* global document, location, getComputedStyle, Event, HTMLInputElement */

/** Shared look-ups of the steps; runs in the page. */
export function pageKit() {
  const all = (sel, root = document) => [...root.querySelectorAll(sel)];
  const q = (sel, root = document) => root.querySelector(sel);
  /** The words of an element. 123RF puts whole <style> elements inside its links: they are no words. */
  const textOf = (el) => {
    const styled = (el?.querySelector("style, script") ?? null) !== null, own = styled ? el.cloneNode(true) : el;
    if (styled) for (const inside of all("style, script", own)) inside.remove();
    return (own?.textContent ?? "").replace(/\s+/g, " ").trim();
  };
  const usable = (el) => el !== null && el !== undefined && el.disabled !== true && el.getAttribute("aria-disabled") !== "true";
  /** The first number in a text, in any language: "Total: 14 files", "Celkem: 1 234 souborů"; null when there is none. */
  const numberIn = (el) => { const found = /\d+(?:[ .,]\d{3}(?!\d))*/.exec(textOf(el)); return found === null ? null : Number(found[0].replace(/\D/g, "")); };
  /** What is in front now: a pop-up lies over the page it was opened from. */
  const SCREENS = [["license", "#license-type-modal"], ["choose", "#upload-content-modal"], ["queue", "#upload-progress-wrapper"], ["upload", "#goto-ftp-upload"], ["manage", "#manage-content-tabs"]];
  const screen = () => SCREENS.find(([, sel]) => q(sel) !== null)?.[0] ?? "";
  const boxes = () => all('#manage-content-gallery input[type="checkbox"]');
  /** 123RF gives several elements the same id: the list has a table for its head and one for its rows. */
  const taken = (cell) => cell.closest('[id="success-upload-table-list"]') !== null;
  const cells = (ok) => all('#upload-progress-wrapper [id="file-name"]').filter((cell) => taken(cell) === ok && textOf(cell) !== "");
  const names = () => cells(true).map(textOf);
  /** What stands beside a name in the list of unsuccessful files: 123RF's words, "Vector is in process queue now." */
  const wordsBy = (cell) => {
    const known = '[id="number"], [id="file-name"], [id="file-type"]';
    return [...(cell.closest("tr") ?? cell.parentElement).children].filter((el) => !el.matches(known) && q(known, el) === null).map(textOf).join(" ").trim().slice(0, 200);
  };
  const refused = () => cells(false).map((cell) => ({ name: textOf(cell), why: wordsBy(cell) }));
  const press = (el) => { if (!usable(el)) return false; el.click(); return true; };
  const pressOn = (where, sel) => screen() === where && press(q(sel));
  return { all, q, textOf, usable, numberIn, screen, boxes, names, refused, press, pressOn };
}

/**
 * The Upload Queue: what 123RF took out of its FTP folder, and whether it is through. The site is in
 * English or in Czech, whatever the account says; a number below 100 % is `working` in any language.
 * A word that is neither: the flow waits until the list stands still.
 */
function readQueue(kit) {
  if (kit.screen() !== "queue") return null;
  const status = kit.textOf(kit.q("#uploading-percentage-status")).slice(0, 80), names = kit.names();
  const percent = /(\d+)\s*%|%\s*(\d+)/.exec(status), working = percent !== null && Number(percent[1] ?? percent[2]) < 100;
  return { status, done: !working && (percent !== null || /^\W*(completed?|dokon[cč]eno)(?!\p{L})/iu.test(status)), working, names, total: kit.numberIn(kit.q("#total-uploaded-file")) ?? names.length, refused: kit.refused() };
}

/**
 * A pop-up that is neither of the two the robot knows: something is asked that it must not guess. 123RF's tutorial,
 * "Guide 1/2 … Skip, Next", asks nothing; the mark on its button is the same in every language.
 */
function readDialog(kit) {
  const known = "#upload-content-modal, #license-type-modal";
  const cookies = (el) => /cookie|consent|onetrust/i.test(`${el.id} ${el.getAttribute("class") ?? ""}`);
  const tour = (el) => el.closest(".__floater") !== null || el.querySelector('button[data-action="skip"]') !== null;
  const visible = (el) => { const look = getComputedStyle(el); return look.display !== "none" && look.visibility !== "hidden" && el.getAttribute("aria-hidden") !== "true"; };
  const shown = kit.all('.modal.show, [role="dialog"][aria-modal="true"], [role="alertdialog"]')
    .find((el) => el.querySelector(known) === null && !cookies(el) && !tour(el) && visible(el) && kit.textOf(el) !== "");
  if (shown === undefined) return null;
  const buttons = kit.all("button", shown).map((el) => ({ text: kit.textOf(el).slice(0, 60), handle: el.getAttribute("data-testid") ?? "" }));
  const words = shown.cloneNode(true);
  for (const button of kit.all("button", words)) button.remove();
  for (const el of kit.all("*", words)) el.append(" "); // a title and its text are two words, not one
  return { text: kit.textOf(words).slice(0, 400), buttons: buttons.slice(0, 8) };
}

/**
 * Signed in, but on another page of 123RF. Its "Log in" button is there exactly while nobody
 * is signed in; a sign-in form is left alone.
 */
function readHome(kit) {
  if (/\/(login|register|forget\w*)/i.test(location.pathname) || kit.textOf(document.body) === "") return false;
  return kit.q('#sidebar-button-login, #login-button, input[type="password"]') === null;
}

/** The helpers `readPage` calls by name; they are shipped along. */
export const READ_HELPERS = [readQueue, readDialog, readHome];

/** Everything the flow needs to know about the page, in one reading. */
export function readPage(kit) {
  const signedIn = kit.q("#contributor-side-menu, #contributor-side-layout, #manage-content-tabs, #goto-ftp-upload") !== null;
  const count = (tab) => kit.numberIn(kit.q(`#${tab}-total-counter`));
  const pages = kit.q("#pagination-manage-content-input"), submit = kit.q("#save-img-details-btn");
  return {
    origin: String(location.origin), path: String(location.pathname), signIn: false, signedIn, home: !signedIn && readHome(kit),
    screen: kit.screen(), onTab: !/active/i.test(["pending", "rejected", "accepted"].map((tab) => kit.q(`#${tab}-tab`)?.getAttribute("class") ?? "").join(" ")),
    commercial: kit.q("#licensetype-rb-commercial")?.checked === true,
    counts: { draft: count("draft"), pending: count("pending") },
    page: { n: Number(pages?.value) || 1, of: Number(pages?.getAttribute("max")) || 1 },
    cards: kit.boxes().map((box) => ({ id: box.id, picked: box.checked === true, complete: kit.q(`[id="file-${box.id}-icon-green-tick-images"]`) !== null })),
    submit: submit === null ? null : { count: kit.numberIn(submit), can: kit.usable(submit) },
    queue: readQueue(kit), dialog: readDialog(kit), tour: kit.usable(kit.q('[role="alertdialog"] button[data-action="skip"]')),
    notice: kit.all('[class*="toast"], [class*="Toast"], [role="alert"]').map(kit.textOf).filter((text) => text !== "").join(" · ").slice(0, 200),
  };
}

/** "Skip" of 123RF's tutorial (user, 2026-12-26). */
export function skipTour(kit) { return kit.press(kit.q('[role="alertdialog"] button[data-action="skip"]')); }

/** "Upload content": without it, files of the FTP folder never come to Draft. */
export function pressUpload(kit) { return kit.pressOn("manage", "#upload-content-button"); }

export function pressVectors(kit) { return kit.pressOn("choose", "#upload-vectors-card"); }

export function pickCommercial(kit) { return kit.pressOn("license", "#licensetype-rb-commercial"); }

/** "Proceed" of the licence pop-up. */
export function pressLicense(kit) {
  return kit.q("#licensetype-rb-commercial")?.checked === true && kit.pressOn("license", "#upload-new-release-button");
}

/** "Upload via FTP". */
export function pressFtp(kit) { return kit.pressOn("upload", "#goto-ftp-upload"); }

/** "Refresh FTP": 123RF looks into its folder once more. */
export function pressRefresh(kit) { return kit.pressOn("queue", "#textlink-refresh-ftp"); }

/** "Proceed" of the queue. It accepts 123RF's agreement: only with files in the list, and only when Start said so. */
export function pressProceed(kit) { return kit.names().length > 0 && kit.pressOn("queue", "#goto-manage-content"); }

/** "Select all on this page". */
export function pressSelectAll(kit) { return kit.pressOn("manage", "#selectAll"); }

/** Ticks or unticks one file. */
export function toggleCard(kit, id) { return kit.press(kit.boxes().find((box) => box.id === id)); }

/** The page number is a field: a number and Enter. */
export function goToPage(kit, n) {
  const field = kit.q("#pagination-manage-content-input");
  if (!kit.usable(field) || n > Number(field.getAttribute("max"))) return false;
  field.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(field, String(n));
  for (const type of ["input", "change"]) field.dispatchEvent(new Event(type, { bubbles: true }));
  for (const type of ["keydown", "keypress", "keyup"]) field.dispatchEvent(new KeyboardEvent(type, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
  field.blur();
  return true;
}

/** Submits, but only when exactly these files are ticked and the button does not say another number. */
export function pressSubmit(kit, ids) {
  const picked = kit.boxes().filter((box) => box.checked).map((box) => box.id);
  const button = kit.q("#save-img-details-btn"), count = kit.numberIn(button);
  if (ids.length === 0 || picked.length !== ids.length || !ids.every((id) => picked.includes(id))) return false;
  return (count === null || count === ids.length) && kit.pressOn("manage", "#save-img-details-btn");
}
