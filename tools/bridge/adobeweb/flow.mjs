// flow.mjs — "submit everything in tab New" on Adobe Stock, against an abstract
// page (page.mjs), so it is proven without Adobe. One round = one page of at most
// 100 files: prepare (prepare.mjs) → submit (submit.mjs) → load the tab again. A
// file counts as submitted only when it has left the tab. Files that cannot turn
// green stay on Adobe, named with the reason; nothing is ever deleted.

import { PAGE_SIZE } from "./page.mjs";
import { learnNames, preparePage } from "./prepare.mjs";
import { submitPage } from "./submit.mjs";
import { createTally } from "./tally.mjs";
import { checkCancel, DEFAULTS, sleep, StopRun, until, untilCalm } from "./waits.mjs";

const NOT_SENT = "Adobe did not take it when it was submitted";
const FACE = "Adobe sees a person in it and wants a model release";
/** Adobe's own reasons to take nothing more from this account now. */
const BLOCKED = {
  limit: "Adobe’s submission limit is reached: too many of your files wait for review, or this week’s maximum is used up. Try again when Adobe has reviewed some, or next week",
  payout: "Adobe wants your payout information first — set it up in your Adobe Stock account, then start again",
};

/** Waits for a signed-in tab New; the user signs in themselves, in the window. */
async function waitSignedIn(page, o) {
  let away = 0;
  let pressed = false;
  let opened = Date.now();
  const inside = await until(page.read, async (r) => {
    if (r.signedIn) return true;
    away += 1;
    if (/^https?:/.test(r.origin)) o.site = new URL(r.origin).host;
    if (away >= 3) o.tally.phase("sign-in");
    if (r.signIn && !pressed) { pressed = true; await page.pressSignIn(); return false; }
    // Signed in, but Adobe landed on another of its pages: go to the tab.
    const elsewhere = r.onAdobe && !r.signIn && !r.path.includes("/uploads");
    if (elsewhere && Date.now() - opened > o.reopenMs) { opened = Date.now(); await page.open(1); }
    return false;
  }, o.loginMs, o);
  if (inside === null) throw new StopRun("auth", "nobody signed in to Adobe Stock in the browser window — sign in there once, then start again");
}

/** Loads page `n` and answers its calm reading: files shown and none still arriving, or truly empty. */
async function openPage(page, n, o) {
  checkCancel(o);
  await page.open(n);
  await waitSignedIn(page, o);
  o.tally.done("signed-in");
  o.tally.phase("loading");
  const calm = (r) => r.signedIn && !r.loading;
  const shown = await untilCalm(page.read, (r) => calm(r) && !r.tiles.some((t) => t.state === "busy") && r.panel?.category !== null, o.busyMs, o)
    ?? await until(page.read, calm, o.loadMs, o);
  if (shown === null) throw new StopRun("page", "Adobe’s New tab did not finish loading");
  o.tally.done("opened");
  const here = shown.tiles.length;
  o.tally.inNew(shown.total ?? (here < PAGE_SIZE ? (n - 1) * PAGE_SIZE + here : null));
  return shown;
}

/** The ids of `ready` that are still in tab New after the submit. */
async function stillThere(page, n, ready, o) {
  const shown = await openPage(page, n, o);
  const here = new Set(shown.tiles.map((t) => t.id));
  return { shown, left: ready.filter((id) => here.has(id)) };
}

/** Loads the tab again until the sent files are gone; Adobe's list may lag behind. */
async function verifySent(page, n, ready, sent, o) {
  let look = await stillThere(page, n, ready, o);
  const expected = ready.length - sent.dropped.length;
  const tries = sent.all ? o.lagTries : 1;
  for (let i = 0; i < tries && ready.length - look.left.length < expected; i += 1) {
    await sleep(o.lagMs, o.signal);
    look = await stillThere(page, n, ready, o);
  }
  if (!sent.all && look.shown.tiles.length >= PAGE_SIZE) {
    // Adobe did not say that all went: a file pushed to the next page is not a sent one.
    const next = await stillThere(page, n + 1, ready, o);
    look = { shown: await openPage(page, n, o), left: [...look.left, ...next.left] };
  }
  noteRefused(look, sent, o);
  o.tally.submitted(ready.length - look.left.length);
  if (look.left.length < ready.length) o.tally.done("counted");
  if (look.shown.blocked === null) await learnNames(page, look.shown.tiles, o);
  return look.shown;
}

/** Files that came back. Under a limit nothing is wrong with them: the limit itself is the reason. */
function noteRefused(look, sent, o) {
  for (const id of look.left) {
    if (sent.dropped.includes(id)) o.tally.refused({ id, name: "", reason: FACE });
    else if (look.shown.blocked === null) o.tally.refused({ id, name: "", reason: NOT_SENT });
  }
}

/** The end of a test run: what was ready, and the files the last pop-up left out. */
async function noteTried(page, sent, o) {
  if (sent.on > 0) o.tally.set({ tried: sent.on });
  for (const id of sent.dropped) o.tally.stuck({ id, name: "", reason: FACE });
  if (sent.dropped.length > 0) await learnNames(page, (await page.read())?.tiles ?? [], o);
}

async function runRounds(page, want, o) {
  let n = 1;
  let shown = await openPage(page, n, o);
  for (let round = 1; round <= o.maxRounds; round += 1) {
    if (shown.tiles.length === 0) return;
    if (shown.blocked !== null) throw new StopRun(shown.blocked, BLOCKED[shown.blocked]);
    o.tally.set({ round, page: n, onPage: shown.tiles.length, ...(round === 1 ? { total: shown.total ?? shown.tiles.length } : {}) });
    const page1 = await preparePage(page, want, o);
    const fresh = page1.ready.filter((id) => !o.tally.isRefused(id));
    o.tally.set({ ready: fresh.length });
    if (fresh.length === 0) {
      if (page1.files < PAGE_SIZE) return;
      n += 1;
    } else {
      const sent = await submitPage(page, fresh.length, want.stopBeforeSubmit === true, o);
      if (want.stopBeforeSubmit === true) { await noteTried(page, sent, o); return; }
      shown = await verifySent(page, n, page1.ready, sent, o);
      continue;
    }
    shown = await openPage(page, n, o);
  }
}

/** A window closed during the sign-in: the site it showed tells the person (and us) how far it was. */
function closedReason(steps, site) {
  if (steps.includes("signed-in")) return "the browser window was closed";
  return `the browser window was closed before you were signed in${site === undefined ? "" : ` — it last showed ${site}`}`;
}

function failureOf(err, steps, site) {
  if (err instanceof StopRun) return { code: err.code, reason: err.message };
  const text = String(err?.message ?? "");
  if (/closed/i.test(text)) return { code: "browser", reason: closedReason(steps, site) };
  return { code: "page", reason: `the Adobe page could not be driven: ${text.slice(0, 200)}` };
}

/**
 * Runs the whole job. `want` = { category, ai: "yes" | "no" | "keep",
 * byHand, stopBeforeSubmit }. Always answers with what was done, also when it stopped.
 */
export async function runAdobeSubmit(page, want, options = {}) {
  const tally = createTally(options.onProgress);
  const o = { ...DEFAULTS, ...options, tally, dropped: [] };
  const trial = want.stopBeforeSubmit === true;
  try {
    await runRounds(page, want, o);
    return { ok: true, trial, ...tally.result() };
  } catch (err) {
    const done = tally.result();
    return { ok: false, trial, ...failureOf(err, done.steps, o.site), ...done };
  }
}
