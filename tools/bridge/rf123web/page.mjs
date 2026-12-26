// page.mjs — 123RF's contributor site as the flow (flow.mjs) sees it: named reads and
// presses, no selectors. `pageOf` binds the in-page steps to anything that can run them;
// `cdpRf123Page` is that for one real browser page.

import { leaveFreely, load, sourceOf, stepRunner } from "../webdriver/pagesteps.mjs";
import * as steps from "./steps.mjs";

export const RF123_ORIGIN = "https://www.123rf.com";
/** 123RF has the same site under an address per language, "cz.123rf.com"; a test's own page is only itself. */
const LANGUAGE_SITE = /^https:\/\/[a-z]{2}\.123rf\.com$/;
/** The user's own address of tab Draft. */
export const DRAFT_PATH = "/contributor/manage-content?tab=draft";

/** `run(step, arg)` executes one in-page step, `open()` loads tab Draft from its first page. */
export function pageOf(run, open, origin) {
  return {
    open,
    /**
     * `onSite`: the sign-in may happen on another address, which the robot must leave alone. A tutorial that lies
     * over the page is skipped by the way, whatever step the run is at.
     */
    read: async () => {
      const r = await run(steps.readPage);
      if (r?.tour === true) await run(steps.skipTour);
      return r === null || r === undefined ? null : { ...r, onSite: r.origin === origin || (origin === RF123_ORIGIN && LANGUAGE_SITE.test(r.origin)) };
    },
    uploadContent: () => run(steps.pressUpload),
    vectors: () => run(steps.pressVectors),
    commercial: () => run(steps.pickCommercial),
    license: () => run(steps.pressLicense),
    viaFtp: () => run(steps.pressFtp),
    refresh: () => run(steps.pressRefresh),
    proceed: () => run(steps.pressProceed),
    selectAll: () => run(steps.pressSelectAll),
    toggle: (id) => run(steps.toggleCard, id),
    goTo: (n) => run(steps.goToPage, n),
    submit: (ids) => run(steps.pressSubmit, ids),
  };
}

/** One step as a self-contained page expression with its JSON argument. */
export const stepSource = (fn, arg) => sourceOf(steps.pageKit, fn === steps.readPage ? steps.READ_HELPERS : [], fn, arg);

/** 123RF's page in one browser session. */
export function cdpRf123Page(connection, sessionId, origin = RF123_ORIGIN) {
  leaveFreely(connection, sessionId);
  return pageOf(stepRunner(connection, sessionId, stepSource), () => load(connection, sessionId, `${origin}${DRAFT_PATH}`), origin);
}
