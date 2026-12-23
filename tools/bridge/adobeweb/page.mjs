// page.mjs — Adobe's contributor page as the flow (flow.mjs) sees it: named
// reads and presses, no selectors. `pageOf` binds the in-page steps to anything
// that can run them; `cdpAdobePage` is that for one real browser page.

import { evaluate, navigate } from "../webdriver/cdp.mjs";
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
export function stepSource(fn, arg) {
  const helpers = (SHIPPED.get(fn) ?? []).map((f) => f.toString()).join("\n");
  return `(() => {\n${helpers}\nconst kit = (${steps.pageKit.toString()})();\nreturn (${fn.toString()})(kit${arg === undefined ? "" : `, ${JSON.stringify(arg)}`});\n})()`;
}

/** A step that ran into a page load answers null: the flow reads again. */
const BETWEEN_PAGES = /context|navigated|cannot find|target closed/i;

/** Adobe's page in one browser session. */
export function cdpAdobePage(connection, sessionId, origin = ADOBE_ORIGIN) {
  // "Leave site? Changes may not be saved": the robot saves first, so leaving is right.
  connection.on("Page.javascriptDialogOpening", (_params, from) => {
    if (from === sessionId) void connection.send("Page.handleJavaScriptDialog", { accept: true }, sessionId).catch(() => null);
  });
  const run = async (fn, arg) => {
    try {
      return await evaluate(connection, stepSource(fn, arg), sessionId);
    } catch (err) {
      if (connection.closed === null && BETWEEN_PAGES.test(String(err?.message))) return null;
      throw err;
    }
  };
  const open = async (n, tab) => {
    const at = await evaluate(connection, "location.origin + ' ' + location.pathname", sessionId).catch(() => "");
    const [here, path] = String(at).split(" ");
    await navigate(connection, tabUrl(origin, here === origin ? path : "", tab, n), sessionId).catch((err) => {
      if (connection.closed !== null || !BETWEEN_PAGES.test(String(err?.message))) throw err;
    });
  };
  return pageOf(run, open, origin);
}
