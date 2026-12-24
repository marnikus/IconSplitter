// page.mjs — Shutterstock's page "Not submitted" as the flow (flow.mjs) sees it: named
// reads and presses, no selectors. `pageOf` binds the in-page steps to anything that can
// run them; `cdpShutterPage` is that for one real browser page.

import { createEyes } from "../webdriver/eyes.mjs";
import { createHands } from "../webdriver/hands.mjs";
import { leaveFreely, load, sourceOf, stepRunner } from "../webdriver/pagesteps.mjs";
import { createStage } from "../webdriver/stage.mjs";
import { sightPage } from "./sight.mjs";
import * as steps from "./steps.mjs";

export const SHUTTER_ORIGIN = "https://submit.shutterstock.com";
export const TAB_PATH = "/portfolio/not_submitted/photo";

/**
 * A file just uploaded has no picture yet, and so no number: it is read by its name. When the
 * picture comes in the middle of a run it keeps that name as its id, else it would seem to be gone.
 */
function createIds() {
  const byName = new Set(), numbers = new Map();
  return ({ id, name }) => {
    if (byName.has(name)) return name;
    if (id !== name) { numbers.set(name, id); return id; }
    if (numbers.has(name)) return numbers.get(name);
    byName.add(name);
    return name;
  };
}

/** `run(step, arg)` executes one in-page step, `open()` loads the tab from its first page. */
export function pageOf(run, open, origin) {
  const idFor = createIds();
  return {
    open,
    /** `onSite`: the sign-in may happen on another address, which the robot must leave alone. */
    read: async () => {
      const r = await run(steps.readPage);
      return r === null || r === undefined ? null : { ...r, onSite: r.origin === origin, cards: r.cards.map((card) => ({ ...card, id: idFor(card) })) };
    },
    nextPage: () => run(steps.pressNextPage),
    selectPage: () => run(steps.pressSelectPage),
    toggle: (id) => run(steps.toggleCard, id),
    setDescription: (name, text) => run(steps.setDescription, { name, text }),
    typeKeywords: (name, text) => run(steps.typeKeywords, { name, text }),
    enterKeywords: () => run(steps.enterKeywords),
    openChoices: (field) => run(steps.openChoices, field),
    choices: () => run(steps.readChoices),
    pick: (name) => run(steps.pickChoice, name),
    closeChoices: () => run(steps.closeChoices),
    commercial: () => run(steps.pressCommercial),
    save: () => run(steps.pressSave),
    submit: (ids) => run(steps.pressSubmit, ids),
  };
}

/** One step as a self-contained page expression with its JSON argument. */
export const stepSource = (fn, arg) => sourceOf(steps.pageKit, fn === steps.readPage ? steps.READ_HELPERS : [], fn, arg);

/** Shutterstock's page in one browser session; `bySight(names)` is the same page, read from its picture. */
export function cdpShutterPage(connection, sessionId, origin = SHUTTER_ORIGIN) {
  leaveFreely(connection, sessionId);
  const go = () => load(connection, sessionId, `${origin}${TAB_PATH}?sortOrder=newest`);
  const address = async () => (await connection.send("Page.getNavigationHistory", {}, sessionId).then(({ entries, currentIndex }) => entries[currentIndex]?.url)) ?? "about:blank";
  const bySight = (names) => {
    const eyes = createEyes(connection, sessionId), hands = createHands(connection, sessionId), stage = createStage(connection, sessionId);
    return sightPage({ eyes, hands, stage, address, go }, names, origin);
  };
  return { ...pageOf(stepRunner(connection, sessionId, stepSource), go, origin), bySight };
}
