// declined.mjs — "which files did Adobe not accept, and why?" (2026-12-23): opens
// tab "Not accepted", newest first, presses one file after another and reads the
// reason Adobe shows. It looks only: nothing on Adobe is changed or deleted.
// Always answers with what was read, also when it stopped.

import { PAGE_SIZE } from "./page.mjs";
import { failureOf, waitSignedIn } from "./session.mjs";
import { checkCancel, DEFAULTS, StopRun, until, untilCalm } from "./waits.mjs";

/** Adobe may open another of its tabs after the sign-in. */
const OPEN_TRIES = 3;
/** Files in a row without an answer: then Adobe has stopped answering. */
const SILENT_MAX = 3;

/** Loads page `n` of the tab and answers its calm reading. */
async function openTab(page, n, o) {
  for (let i = 0; i < OPEN_TRIES; i += 1) {
    checkCancel(o);
    await page.open(n);
    await waitSignedIn(page, o);
    o.steps.add("signed-in");
    o.phase("loading");
    const shown = await untilCalm(page.read, (r) => r.signedIn && !r.loading, o.loadMs, o);
    if (shown?.onTab) { o.steps.add("opened"); return shown; }
  }
  throw new StopRun("page", "Adobe’s tab Not accepted did not open");
}

const isoOf = (value) => {
  const ms = typeof value === "number" && value < 1e11 ? value * 1000 : value; // seconds or milliseconds
  const date = new Date(ms ?? Number.NaN);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
};

/** Presses one file and waits until the reason shown is ITS reason; null when Adobe gives none. */
async function reasonOf(page, index, id, o) {
  checkCancel(o);
  const before = (await page.reason())?.id ?? "";
  if (id === null || before !== id) await page.pick(index);
  const mine = (r) => r.id !== "" && (r.id === id || r.id !== before);
  const got = await until(page.reason, mine, o.reasonMs, { ...o, pollMs: Math.min(o.pollMs, o.reasonPollMs) });
  return got === null ? null : { ...got, date: isoOf(got.date) };
}

/** The files of one page, until `count` are read. True when the page brought anything new. */
async function readPageOf(page, shown, count, o) {
  let silent = 0;
  const had = o.files.size;
  for (let i = 0; i < shown.ids.length && o.files.size + o.unread < count; i += 1) {
    if (o.files.has(shown.ids[i])) continue; // a page may move by a file while it is read
    const got = await reasonOf(page, i, shown.ids[i], o);
    silent = got === null ? silent + 1 : 0;
    if (got === null) o.unread += 1; else o.files.set(got.id, got);
    o.tell();
    if (silent >= SILENT_MAX) throw new StopRun("page", "Adobe does not show the reasons any more — try again later");
  }
  return o.files.size > had;
}

async function readTab(page, count, o) {
  for (let n = 1; ; n += 1) {
    const shown = await openTab(page, n, o);
    if (n === 1) { o.total = shown.total ?? (shown.ids.length < PAGE_SIZE ? shown.ids.length : null); o.goal = Math.min(count, o.total ?? count); }
    o.page = n;
    if (shown.ids.length === 0) return;
    o.phase("reasons");
    const fresh = await readPageOf(page, shown, count, o);
    if (!fresh || o.files.size + o.unread >= count || shown.ids.length < PAGE_SIZE) return;
  }
}

/** `page` is the robot's hands on this tab (page.mjs `declined`), `want.count` how many of the newest files to look at. */
export async function runAdobeDeclined(page, want, options = {}) {
  const o = { ...DEFAULTS, ...options, files: new Map(), steps: new Set(), unread: 0, total: null, goal: 0, page: 1, at: "opening" };
  o.tell = () => options.onProgress?.({ phase: o.at, page: o.page, total: o.goal, checked: o.files.size });
  o.phase = (phase) => { if (o.at !== phase) { o.at = phase; o.tell(); } };
  const done = () => ({ checked: o.files.size, total: o.total, unread: o.unread, steps: [...o.steps], files: [...o.files.values()] });
  try {
    await readTab(page, want.count, o);
    return { ok: true, ...done() };
  } catch (err) {
    return { ok: false, ...failureOf(err, [...o.steps], o.site), ...done() };
  }
}
