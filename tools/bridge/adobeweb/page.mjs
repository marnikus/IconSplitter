// page.mjs — Adobe's contributor page as the flow (flow.mjs) sees it: named
// reads and presses, no selectors. `pageOf` binds the in-page steps to anything
// that can run them; `cdpAdobePage` is that for one real browser page.

import { leaveFreely, load, pathOn, sourceOf, stepRunner } from "../webdriver/pagesteps.mjs";
import * as declined from "./declinedsteps.mjs";
import * as dialog from "./dialogsteps.mjs";
import * as steps from "./steps.mjs";

export const ADOBE_ORIGIN = "https://contributor.stock.adobe.com";
/** Files on one page of tab New, and with it the most one Submit can send. */
export const PAGE_SIZE = 100;

/** The address of page `n` of a tab ("uploads" = New), in the language the page is already in. */
export function tabUrl(origin, path, tab, n) {
  const locale = /^\/([a-z]{2}(?:-[a-z]{2})?)(?:\/|$)/i.exec(String(path ?? ""))?.[1];
  const base = `${origin}${locale === undefined ? "" : `/${locale}`}/${tab}`;
  return n > 1 || tab !== "uploads" ? `${base}?limit=${PAGE_SIZE}&page=${n}` : base;
}

/**
 * The robot's hands: `run(step, arg)` executes one in-page step, `open(n, tab)` loads
 * page `n` of a tab. A reading says whether it is of Adobe Stock at all: the
 * sign-in happens on another site, which the robot must leave alone.
 */
export function pageOf(run, open, origin) {
  const reader = (step, arg) => async () => {
    const r = await run(step, arg);
    return r === null || r === undefined ? null : { ...r, onAdobe: r.origin === origin };
  };
  return {
    open: (n) => open(n, "uploads"),
    read: reader(steps.readPage),
    /** Tab "Not accepted": looking only. */
    declined: {
      open: (n) => open(n, "uploads/rejected"), read: reader(declined.readTab, "rejected_page"), pressSignIn: () => run(steps.pressSignIn),
      pick: (index) => run(declined.pressDeclined, index), reason: () => run(declined.readReason),
    },
    /** Tab "In review": only its size is read (counts.mjs). */
    review: { open: (n) => open(n, "uploads/review"), read: reader(declined.readTab, "review_page"), pressSignIn: () => run(steps.pressSignIn) },
    pressSignIn: () => run(steps.pressSignIn),
    selectAll: () => run(steps.selectAll),
    selectOne: (index) => run(steps.selectOne, index),
    setCategory: (value) => run(steps.setCategory, value),
    setNoPeople: () => run(steps.setNoPeople),
    toggleAi: () => run(steps.toggleAi),
    setTitle: (id, title) => run(steps.setTitle, { id, title }),
    save: () => run(steps.pressSave),
    submit: () => run(steps.pressSubmit),
    dialog: () => run(dialog.readDialog),
    tickTerm: () => run(dialog.tickTerm),
    continueTerms: () => run(dialog.pressContinue),
    tickAllFinal: () => run(dialog.tickAllFinal),
    dropFaces: () => run(dialog.dropFaces),
    sendFinal: (count) => run(dialog.pressFinal, count),
    closeDialog: () => run(dialog.closeDialog),
  };
}

/** What a step calls by name, shipped into the page along with it. */
const SHIPPED = new Map([[steps.readPage, steps.READ_HELPERS], [declined.readTab, [steps.servedState]], [declined.readReason, [declined.heldFile]]]);

/** One step as a self-contained page expression with its JSON argument. */
export const stepSource = (fn, arg) => sourceOf(steps.pageKit, SHIPPED.get(fn) ?? [], fn, arg);

/** Adobe's page in one browser session. */
export function cdpAdobePage(connection, sessionId, origin = ADOBE_ORIGIN) {
  leaveFreely(connection, sessionId);
  const open = async (n, tab) => load(connection, sessionId, tabUrl(origin, await pathOn(connection, sessionId, origin), tab, n));
  return pageOf(stepRunner(connection, sessionId, stepSource), open, origin);
}
