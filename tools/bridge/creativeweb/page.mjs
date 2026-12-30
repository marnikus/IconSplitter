// page.mjs — Creative Market's product editor as the flow (flow.mjs) sees it: named reads,
// texts and presses, no selectors. `pageOf` binds the in-page steps to anything that can
// run them; `cdpCreativePage` is that for one real browser page.

import { setFiles } from "../webdriver/cdp.mjs";
import { createHands } from "../webdriver/hands.mjs";
import { leaveFreely, load, sourceOf, stepRunner } from "../webdriver/pagesteps.mjs";
import * as steps from "./steps.mjs";
import { addTags } from "./tags.mjs";

export const CREATIVE_ORIGIN = "https://creativemarket.com";
/** "Add a new product" of the shop menu. */
export const NEW_PATH = "/account/products/new";
export const NEW_PAGE = `${NEW_PATH}?entry_point=shop_menu_add`;
const FIELDS = { gallery: "#product-gallery-file-input-input", sale: '[data-testid="product-file-input"]' };

/**
 * `run(step, arg)` executes one in-page step; `io` = { open(): loads an empty editor, attach(selector, paths): puts
 * files into a field, write(text): types into what has the focus }.
 */
export function pageOf(run, io, origin) {
  return {
    open: io.open,
    read: async () => { const r = await run(steps.readPage); return r === null || r === undefined ? null : { ...r, onSite: r.origin === origin }; },
    pick: (at, name) => run(steps.pickOption, { at, name }),
    title: (text) => run(steps.writeTitle, text),
    openSeo: () => run(steps.openSeo),
    seo: (texts) => run(steps.writeSeo, texts),
    describe: (paragraphs) => run(steps.pasteDescription, paragraphs),
    /** The slower way, for an editor that does not take a paste. */
    async typeDescription(paragraphs) {
      if (await run(steps.focusDescription) !== true) return false;
      await io.write(paragraphs.join(" "));
      return true;
    },
    ai: (yes) => run(steps.answerAi, yes),
    prices: (wanted) => run(steps.writePrices, wanted),
    properties: (names) => run(steps.chooseProperties, names),
    values: (values) => run(steps.writeValues, values),
    occasions: (tags) => run(steps.chooseOccasions, tags),
    tags: (want) => run(addTags, want),
    attach: (field, paths) => io.attach(FIELDS[field], paths),
    show: (field) => run(steps.showZone, FIELDS[field]),
    outline: () => run(steps.outlinePictures),
    save: () => run(steps.pressSave),
    publish: () => run(steps.pressPublish),
  };
}

/** One step as a self-contained page expression with its JSON argument. */
export const stepSource = (fn, arg) => sourceOf(steps.pageKit, fn === steps.readPage ? steps.READ_HELPERS : [], fn, arg);

/** The product editor in one browser session. */
export function cdpCreativePage(connection, sessionId, origin = CREATIVE_ORIGIN) {
  leaveFreely(connection, sessionId);
  const hands = createHands(connection, sessionId);
  return pageOf(stepRunner(connection, sessionId, stepSource), {
    open: () => load(connection, sessionId, `${origin}${NEW_PAGE}`),
    attach: async (selector, paths) => (await setFiles(connection, paths, { selector, sessionId })).ok,
    write: (text) => hands.write(text),
  }, origin);
}
