// routes.mjs — loopback routes of the 123RF run (2026-12-26):
//   POST /rf123-web/start   { sent: [{ name, at }], due, maybe, since, stopBeforeSubmit }  → { runId } at once
//   POST /rf123-web/counts   {}  → { runId }: files in Pending and in Draft (looks only)
//   GET  /rf123-web/progress?runId=…   the live progress and, at the end, the result
//   POST /rf123-web/cancel { runId } · /rf123-web/show · /rf123-web/close
// `sent` = the files the app uploaded to 123RF, to check 123RF's own list against; `due` = how many
// icons of them are not submitted yet, `since` = the newest upload the last submit knew (null = not known), see flow.mjs. The log of the helper never sees a name of it (../webdriver/runroutes.mjs).

import { parsedBody, runRoutes } from "../webdriver/runroutes.mjs";
import { openRf123Browser } from "./browser.mjs";
import { createRf123Runs } from "./run.mjs";

export { rf123WebHealth } from "./browser.mjs";

const MAX_BODY = 8 * 1024 * 1024;
const MAX_FILES = 20_000;
/** How often the page is read; the end-to-end test asks faster, and its page needs no long waits. */
const pollMs = Number(process.env.RF123_WEB_POLL_MS);
const timing = () => ({
  pollMs, emptyMs: pollMs * 20, arriveMs: pollMs * 40, loadMs: pollMs * 200, idleMs: pollMs * 30, refreshMs: pollMs * 5, proceedMs: pollMs * 5, reloadMs: pollMs * 5, partMs: pollMs * 40, lookMs: pollMs * 60, draftMs: pollMs * 400, restMs: pollMs * 60, lagMs: pollMs * 5,
});
const runs = createRf123Runs({ open: () => openRf123Browser(), timing: pollMs > 0 ? timing() : {} });

export const rf123WebBusy = () => runs.holds();

const fileOf = (raw) => (typeof raw?.name === "string" && raw.name !== "" && raw.name.length <= 255 && Number.isFinite(raw.at) ? { name: raw.name, at: raw.at } : null);

const whole = (raw) => (Number.isInteger(raw) && raw >= 0 ? raw : null);

/** The look of ⏱ Auto upload: nothing to ask for. */
export const parseCounts = () => ({ ok: true, want: { job: "rf123-counts" } });

/** What a request may ask for, or why it is refused. */
export function parseStart(text) {
  const raw = parsedBody(text);
  if (raw === null) return { ok: false, reason: "the request body is not a JSON object" };
  if (!Array.isArray(raw.sent) || raw.sent.length > MAX_FILES) return { ok: false, reason: "the list of the uploaded files is missing" };
  const sent = raw.sent.map(fileOf);
  if (sent.includes(null)) return { ok: false, reason: "an uploaded file has no name or no time" };
  return { ok: true, want: { sent, due: whole(raw.due), maybe: whole(raw.maybe) ?? 0, since: whole(raw.since), stopBeforeSubmit: raw.stopBeforeSubmit === true } };
}

export const handleRf123Web = runRoutes(runs, "/rf123-web/", { start: parseStart, counts: parseCounts }, MAX_BODY);
