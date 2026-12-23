// declinedsteps.mjs — what the robot does INSIDE Adobe's tab "Not accepted"
// (/uploads/rejected): it looks, and presses one file at a time to see its reason.
// There is no step here that could change or delete anything. Handles only, like
// steps.mjs, see docs/current/selectors/stock-upload-adobe-web.md.
/* global location, getComputedStyle */

import { servedState } from "./steps.mjs";

/** The tab with this root ("rejected_page", "review_page") as it is shown now; `onTab` is false while Adobe shows another page. */
export function readTab(kit, root) {
  const spinner = kit.byT("content-spinner-wrapper");
  return {
    origin: String(location.origin), path: String(location.pathname),
    signedIn: kit.byT("sub_menu_new") !== null, signIn: kit.byT("header-signin-button") !== null,
    loading: spinner !== null && getComputedStyle(spinner).display !== "none",
    onTab: kit.byT(root) !== null, total: servedState().total,
    ids: kit.all(`[data-t="${root}"] [role="option"]`).map((el) => kit.idOf(el.querySelector("img"))),
  };
}

export function pressDeclined(kit, index) {
  const el = kit.all('[data-t="rejected_page"] [role="option"]')[index];
  if (el === undefined) return false;
  kit.press(el);
  return true;
}

/**
 * What Adobe's own component holds about the file that is SHOWN (`mine` tells it
 * by the number on the page): the reason is a number there, the same in every
 * language. React keeps two copies of a component, and one may still hold the
 * file before, so both are looked at. Read only; null when it is not found.
 */
export function heldFile(el, mine) {
  const key = Object.keys(el).find((k) => k.startsWith("__reactFiber$"));
  let at = key === undefined ? null : el[key];
  for (let i = 0; at !== null && at !== undefined && i < 40; i += 1) {
    const file = [at.memoizedProps?.content, at.alternate?.memoizedProps?.content].find((c) => c?.moderationHistory !== undefined && mine(c));
    if (file !== undefined) return file;
    at = at.return;
  }
  return null;
}

/** The pressed file and its reason; null while Adobe is still loading it. */
export function readReason(kit) {
  const title = kit.byT("rejection-reason-title");
  const form = title?.closest(".content-tagger__form--content") ?? null;
  if (form === null) return null;
  // The last lines are "<File ID>: 123" and, in a box of its own, "<Original name>: x.eps".
  const last = form.lastElementChild;
  const line = last?.textContent ?? "";
  const name = line.slice(line.indexOf(":") + 1).trim();
  const id = /\d{5,}/.exec(last?.previousSibling?.nodeValue ?? "")?.[0] ?? "";
  const held = heldFile(title, (file) => (id === "" ? file.originalName === name : String(file.id) === id));
  const cause = Number.parseInt(held?.moderationHistory?.cause, 10);
  return { id: id || String(held?.id ?? ""), name, date: held?.creationDate ?? null, cause: Number.isInteger(cause) ? cause : null, label: title.textContent.trim() };
}
