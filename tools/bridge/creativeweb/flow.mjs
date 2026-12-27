// flow.mjs — products for Creative Market, one per artboard (user, 2026-12-26: "it will get
// uploading by one artboard per upload"), against an abstract page (page.mjs), so it is
// proven without Creative Market. A product that cannot be filled in is left out and named;
// one that may or may not be saved ends the run: a second try could put it there twice.

import { failureOf } from "../webdriver/session.mjs";
import { createTally } from "../webdriver/tally.mjs";
import { checkCancel, PERSON_MS, StopRun } from "../webdriver/waits.mjs";
import { makeProduct, NOWHERE } from "./product.mjs";

export const DEFAULTS = Object.freeze({
  pollMs: 300, calmReads: 3, loginMs: PERSON_MS, humanMs: PERSON_MS, loadMs: 60_000, reopenMs: 8_000, arriveMs: 15_000,
  stepMs: 15_000, pasteMs: 3_000, saveMs: 90_000,
  // A ZIP with an EPS and a JPG has some megabytes; a slow line needs its time.
  uploadMs: 900_000,
  // The site works on a picture after it has it; its box is empty so long, and it refuses to publish.
  pictureMs: 300_000, againMs: 4_000,
  // For so long each picture is waited for before the tags; after them, before the site itself is asked; and at most.
  firstMs: 30_000, settleMs: 15_000, lostMs: 120_000,
  tagMs: 2_500, tagsAtOnce: 5,
  // So many products in a row that could not be filled in: the page has changed, the next one fails too.
  wrongInRow: 3,
});

/** One product, as it ended; `stop` = the run must end with it. */
async function oneProduct(page, product, want, o) {
  const { id, title } = product;
  const ended = (state, note) => ({ id, title, state, path: "", note, unknownTags: [], leftTags: [] });
  o.pressed = false;
  try {
    return { result: { id, title, ...await makeProduct(page, product, want, o) }, stop: null };
  } catch (err) {
    const code = err instanceof StopRun ? err.code : "";
    if (code === "product") return { result: ended("failed", err.message), stop: null };
    if (code === "unknown") return { result: ended("unknown", err.message), stop: new StopRun("page", `“${title}”: ${err.message}`) };
    // Cancelled, or the window closed: before the press nothing is sold or saved by us, after it nobody can tell.
    return { result: o.pressed ? ended("unknown", NOWHERE) : null, stop: err };
  }
}

async function makeAll(page, want, products, o) {
  let wrong = 0;
  for (const [i, product] of want.products.entries()) {
    checkCancel(o);
    o.title = product.title;
    o.tally.set({ round: i + 1, total: want.products.length, name: product.title });
    const { result, stop } = await oneProduct(page, product, want, o);
    if (result === null) throw stop;
    products.push(result);
    const made = result.state === "draft" || result.state === "published";
    if (made) o.tally.submitted(1); else o.tally.stuck({ id: product.id, name: product.title, reason: result.note });
    if (stop !== null) throw stop;
    wrong = made ? 0 : wrong + 1;
    if (wrong >= o.wrongInRow) throw new StopRun("page", `${wrong} products in a row could not be filled in (${result.note}): the page may have changed`);
  }
}

/**
 * Makes all products. `want` = { products: [{ id, title, paragraphs, tags, seo, size, files: { sale, previews } }],
 * form: { category, subcategory, prices, dpi, properties, ai }, publish }. Always answers with what became of every
 * product it began, also when it stopped; `asked` holds the pop-ups the person had to answer.
 */
export async function runCreative(page, want, options = {}) {
  const tally = createTally(options.onProgress, {});
  const o = { ...DEFAULTS, ...options, tally, asked: [], title: "", outline: "" };
  /** The product's name stays in the bar through all its steps; a question has words of its own. */
  o.phase = (phase) => { if (tally.phaseNow() !== phase) tally.set({ phase, name: phase === "human" ? "" : o.title }); };
  const products = [];
  try {
    await makeAll(page, want, products, o);
    return { ok: true, publish: want.publish, asked: o.asked, products, outline: o.outline, ...tally.result() };
  } catch (err) {
    const done = tally.result();
    return { ok: false, publish: want.publish, asked: o.asked, products, outline: o.outline, ...failureOf(err, done.steps, o.site, "Creative Market"), ...done };
  }
}
