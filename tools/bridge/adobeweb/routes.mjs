// routes.mjs — loopback routes of the Adobe Stock run (2026-12-22):
//   POST /adobe-web/start     { category, ai: "yes"|"no"|"keep", byHand, stopBeforeSubmit }  → { runId } at once
//   GET  /adobe-web/progress?runId=…   the live progress and, at the end, the result
//   POST /adobe-web/cancel    { runId }
//   POST /adobe-web/close     let go of the browser page
// Privacy (RULE 20): the helper's log sees method, status and bytes only — never
// a file name, a title or anything of the Adobe account.

import { openAdobeBrowser } from "./browser.mjs";
import { createAdobeRuns } from "./run.mjs";

export { adobeWebHealth } from "./browser.mjs";

const AI = new Set(["yes", "no", "keep"]);
const MAX_BODY = 65536;
/** The start may name every file made by hand. */
const MAX_START = 4 * 1024 * 1024;
const MAX_NAMES = 10_000;
/** How often the page is read; the end-to-end test asks faster than a person needs. */
const pollMs = Number(process.env.ADOBE_WEB_POLL_MS);
const runs = createAdobeRuns({ open: () => openAdobeBrowser(), timing: pollMs > 0 ? { pollMs } : {} });

/** A run in flight, or one that just ended: the helper must not restart before the app has the result. */
export const adobeWebBusy = () => runs.holds();

function parsed(text) {
  try {
    const value = JSON.parse(String(text));
    return value !== null && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

const isNames = (value) => Array.isArray(value) && value.length <= MAX_NAMES
  && value.every((name) => typeof name === "string" && name !== "" && name.length <= 300);

/** What a request may ask for, or why it is refused. The AI answer is never assumed. */
export function parseStart(text) {
  const raw = typeof text === "string" ? parsed(text) : null;
  if (raw === null) return { ok: false, reason: "the request body is not a JSON object" };
  if (typeof raw.category !== "string" || !/^\d{5}$/.test(raw.category)) return { ok: false, reason: "no Adobe category was chosen" };
  if (!AI.has(raw.ai)) return { ok: false, reason: "answer first whether the files were made with generative AI" };
  const byHand = raw.byHand ?? [];
  if (!isNames(byHand)) return { ok: false, reason: "the list of files made by hand cannot be used" };
  return { ok: true, want: { category: raw.category, ai: raw.ai, byHand, stopBeforeSubmit: raw.stopBeforeSubmit === true } };
}

export async function handleAdobeStart(req, res, post, json) {
  const asked = parseStart(await post(req, MAX_START));
  if (!asked.ok) return json(res, 400, { ok: false, code: "bad-request", reason: asked.reason });
  const run = runs.start(asked.want);
  if (!run.ok) return json(res, 409, { ok: false, code: run.code, reason: run.reason, runId: run.runId });
  return json(res, 200, { ok: true, runId: run.runId, byHand: asked.want.byHand.length }); // the app checks that its marks arrived
}

export function handleAdobeProgress(req, res, json) {
  const runId = new URL(String(req.url ?? "/"), "http://127.0.0.1").searchParams.get("runId") ?? "";
  return json(res, 200, { ok: true, busy: runs.busy(), run: runs.look(runId) });
}

export async function handleAdobeCancel(req, res, post, json) {
  const raw = parsed(await post(req, MAX_BODY)) ?? {};
  return json(res, 200, { ok: true, cancelled: runs.cancel(typeof raw.runId === "string" ? raw.runId : "") });
}

export async function handleAdobeClose(req, res, post, json) {
  await post(req, MAX_BODY);
  return json(res, 200, { ok: true, closed: runs.close() });
}

/** The four routes behind one line of the server. */
export function handleAdobeWeb(req, res, url, { readBody, json }) {
  if (req.method === "GET" && url === "/adobe-web/progress") return handleAdobeProgress(req, res, json);
  if (req.method !== "POST") return json(res, 404, { reason: "not found" });
  if (url === "/adobe-web/start") return handleAdobeStart(req, res, readBody, json);
  if (url === "/adobe-web/cancel") return handleAdobeCancel(req, res, readBody, json);
  if (url === "/adobe-web/close") return handleAdobeClose(req, res, readBody, json);
  return json(res, 404, { reason: "not found" });
}
