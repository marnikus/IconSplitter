// routes.mjs — loopback routes of the Adobe Stock run (2026-12-22):
//   POST /adobe-web/start     { category, ai: "yes"|"no"|"keep", stopBeforeSubmit }  → { runId } at once
//   POST /adobe-web/declined  { count }  → { runId }: why files were not accepted (looks only)
//   POST /adobe-web/counts    {}  → { runId }: files in review and in New (looks only)
//   GET  /adobe-web/progress?runId=…   the live progress and, at the end, the result
//   POST /adobe-web/cancel    { runId }
//   POST /adobe-web/show      bring the Adobe window to the front
//   POST /adobe-web/close     let go of the browser page
// Privacy (RULE 20): the helper's log sees method, status and bytes only — never
// a file name, a title or anything of the Adobe account.

import { parsedBody as parsed, runRoutes } from "../webdriver/runroutes.mjs";
import { openAdobeBrowser } from "./browser.mjs";
import { createAdobeRuns } from "./run.mjs";

export { adobeWebHealth } from "./browser.mjs";

const AI = new Set(["yes", "no", "keep"]);
const MAX_DECLINED = 10_000;
/** How often the page is read; the end-to-end test asks faster than a person needs. */
const pollMs = Number(process.env.ADOBE_WEB_POLL_MS);
const runs = createAdobeRuns({ open: () => openAdobeBrowser(), timing: pollMs > 0 ? { pollMs } : {} });

/** A run in flight, or one that just ended: the helper must not restart before the app has the result. */
export const adobeWebBusy = () => runs.holds();

/** What a request may ask for, or why it is refused. The AI answer is never assumed. */
export function parseStart(text) {
  const raw = parsed(text);
  if (raw === null) return { ok: false, reason: "the request body is not a JSON object" };
  if (typeof raw.category !== "string" || !/^\d{5}$/.test(raw.category)) return { ok: false, reason: "no Adobe category was chosen" };
  if (!AI.has(raw.ai)) return { ok: false, reason: "answer first whether the files were made with generative AI" };
  return { ok: true, want: { category: raw.category, ai: raw.ai, stopBeforeSubmit: raw.stopBeforeSubmit === true } };
}

/** How many of the newest files of tab "Not accepted" to look at. */
export function parseDeclined(text) {
  const count = parsed(text)?.count;
  if (!Number.isInteger(count) || count < 1 || count > MAX_DECLINED) return { ok: false, reason: `say how many images to check, 1 to ${MAX_DECLINED}` };
  return { ok: true, want: { job: "declined", count } };
}

const parseCounts = () => ({ ok: true, want: { job: "counts" } });

/** The routes behind one line of the server. */
export const handleAdobeWeb = runRoutes(runs, "/adobe-web/", { start: parseStart, declined: parseDeclined, counts: parseCounts });
