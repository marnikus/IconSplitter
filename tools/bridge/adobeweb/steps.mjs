// steps.mjs — what the robot does INSIDE Adobe's contributor page (tab "New").
// Each step is self-contained: `stepSource` ships it into the page together with
// `pageKit`. Handles only: data-t names, roles, ids and form values — never the
// visible words, because the page is translated (/uk/uploads), and never the
// hashed class names. Taken from Adobe's own page code (2026-12-22), see
// docs/current/selectors/stock-upload-adobe-web.md.
/* global document, window, location, getComputedStyle, MouseEvent, Event */

/** Shared look-ups of the steps; runs in the page. */
export function pageKit() {
  const all = (sel, root = document) => [...root.querySelectorAll(sel)];
  const q = (sel, root = document) => root.querySelector(sel);
  const byT = (name, root = document) => root.querySelector(`[data-t="${name}"]`);
  const usable = (el) => el !== null && el.disabled !== true && el.getAttribute("aria-disabled") !== "true";
  const idOf = (img) => /_F_(\d+)_/.exec(img?.getAttribute("src") ?? "")?.[1] ?? null;
  const tileEls = () => all('[data-t="assets-content-grid"] [role="option"]');
  const isPicked = (el) => el.getAttribute("aria-selected") === "true";
  const press = (el, init = {}) => { el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window, ...init })); };
  /** Sets a form value the way typing does, so the page's own handlers see it. */
  const setValue = (el, value) => {
    const owner = Object.getPrototypeOf(el);
    const setter = Object.getOwnPropertyDescriptor(owner, "value")?.set;
    if (setter) setter.call(el, value); else el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  };
  /** The dot under a file: green and yellow may be sent, red may not; no dot = still arriving, or unusable. */
  const stateOf = (el) => {
    const box = el.closest(".content-grid-elements") ?? el.parentElement;
    const dot = box.querySelector("i.icon-radio-active");
    if (dot !== null) return dot.classList.contains("red") ? "red" : "ready";
    return box.querySelector(".icon-alert") !== null ? "broken" : "busy";
  };
  const panelIds = () => (byT("asset-sidebar-footer-file-ids")?.firstChild?.nodeValue ?? "").match(/\d{5,}/g) ?? [];
  return { all, q, byT, usable, idOf, tileEls, isPicked, press, setValue, stateOf, panelIds };
}

/** The right side: what the selected files say together. */
function readPanel(kit) {
  if (kit.byT("content-side-panel") === null) return null;
  const select = kit.q('[data-t="content-tagger-category-wrapper"] select[name="category"]');
  const no = kit.byT("has-release-no");
  const ai = kit.q("#content-tagger-generative-ai-checkbox");
  const words = kit.byT("content-keywords-ui-textarea");
  const include = kit.q('[data-t="asset-sidebar-submission-checkbox"] input');
  const footer = kit.byT("asset-sidebar-footer-file-ids")?.lastChild?.nodeValue ?? "";
  return {
    ids: kit.panelIds(), name: footer.slice(footer.indexOf(":") + 1).trim(),
    category: select === null ? null : select.value,
    noPeople: no !== null && no.checked === true,
    answered: no !== null && no.closest('[data-field-is-valid="false"]') === null,
    ai: ai === null ? null : ai.indeterminate === true ? "mixed" : ai.checked ? "yes" : "no",
    title: kit.byT("asset-title-content-tagger")?.value ?? null,
    keywords: words === null ? null : words.value.split(",").filter((w) => w.trim() !== "").length,
    leftOut: include !== null && include.checked !== true && include.disabled !== true,
  };
}

/**
 * What Adobe's server wrote into the page when it was loaded (never updated by a
 * press): how many files tab New holds, and why this account may not submit now.
 */
function servedState() {
  try {
    const raw = window.__react_context__;
    const state = (typeof raw === "string" ? JSON.parse(decodeURIComponent(raw)) : raw)?.reduxState;
    const total = state?.contentMeta?.contentTotal;
    const may = state?.user?.canSubmitAssetsToModeration;
    const why = { SUBMISSION_LIMIT_REACHED: "limit", PAYMENT_PROVIDER_NOT_CONFIGURED: "payout" }[state?.user?.submissionEligibilityDisabledReason];
    return { total: Number.isInteger(total) ? total : null, blocked: may === true ? null : why ?? null };
  } catch {
    return { total: null, blocked: null };
  }
}

/** The helpers `readPage` calls by name; `stepSource` ships them along. */
export const READ_HELPERS = [readPanel, servedState];

/** Everything the flow needs to know about the page, in one reading. */
export function readPage(kit) {
  const spinner = kit.byT("content-spinner-wrapper");
  const submit = kit.byT("submit-moderation-button");
  return {
    origin: String(location.origin), path: String(location.pathname),
    signedIn: kit.byT("sub_menu_new") !== null,
    signIn: kit.byT("header-signin-button") !== null,
    loading: spinner !== null && getComputedStyle(spinner).display !== "none",
    ...servedState(),
    tiles: kit.tileEls().map((el) => ({
      id: kit.idOf(el.querySelector("img")), selected: kit.isPicked(el), state: kit.stateOf(el), saveFailed: el.querySelector(".error-tile") !== null,
    })),
    submit: { can: kit.usable(submit), count: Number(/\d+/.exec(submit?.textContent ?? "")?.[0] ?? 0) },
    saving: kit.byT("save-upload-spinner") !== null,
    canSave: kit.usable(kit.byT("save-work")),
    sent: kit.q('.alert--success[role="alert"]') !== null,
    panel: readPanel(kit),
  };
}

export function pressSignIn(kit) {
  const button = kit.byT("header-signin-button");
  if (button === null) return false;
  button.click();
  return true;
}

/**
 * Selects every file. Adobe's "Select All" is a toggle, so it is pressed only
 * while it is off; when it is missing, the unselected files are Ctrl-clicked.
 */
export function selectAll(kit) {
  const open = kit.tileEls().filter((el) => !kit.isPicked(el) && ["red", "ready"].includes(kit.stateOf(el)));
  if (open.length === 0) return "done";
  const box = kit.all('[data-t="assets-content-grid-wrapper"] input[type="checkbox"]')
    .find((el) => el.closest('[data-t]')?.getAttribute("data-t") === "assets-content-grid-wrapper");
  if (box !== undefined && box.checked !== true) { box.click(); return "pressed"; }
  kit.press(open[0], { ctrlKey: true });
  return "added";
}

/** Selects one file alone: a plain click, as a person does. */
export function selectOne(kit, index) {
  const el = kit.tileEls()[index];
  if (el === undefined) return false;
  kit.press(el);
  return true;
}

/** Ctrl-click: puts each of these files into the selection, or takes it out. */
export function toggleFiles(kit, indexes) {
  for (const index of indexes) {
    const el = kit.tileEls()[index];
    if (el !== undefined) kit.press(el, { ctrlKey: true });
  }
  return true;
}

export function setCategory(kit, value) {
  const select = kit.q('[data-t="content-tagger-category-wrapper"] select[name="category"]');
  if (select === null || !kit.all("option", select).some((o) => o.value === value)) return false;
  kit.setValue(select, value);
  return true;
}

/** "Recognizable people or property?" → No, for every selected file. */
export function setNoPeople(kit) {
  const no = kit.byT("has-release-no");
  if (!kit.usable(no)) return false;
  no.click();
  return true;
}

export function toggleAi(kit) {
  const box = kit.q("#content-tagger-generative-ai-checkbox");
  if (!kit.usable(box)) return false;
  box.click();
  return true;
}

/** Writes the title of ONE file: refused unless exactly that file is selected. */
export function setTitle(kit, arg) {
  const picked = kit.tileEls().filter(kit.isPicked);
  const ids = kit.panelIds();
  const box = kit.byT("asset-title-content-tagger");
  if (picked.length !== 1 || ids.length !== 1 || ids[0] !== arg.id || !kit.usable(box)) return false;
  kit.setValue(box, arg.title);
  return true;
}

export function pressSave(kit) {
  const button = kit.byT("save-work");
  if (!kit.usable(button)) return false;
  button.click();
  return true;
}

export function pressSubmit(kit) {
  const button = kit.byT("submit-moderation-button");
  if (!kit.usable(button)) return false;
  button.click();
  return true;
}
