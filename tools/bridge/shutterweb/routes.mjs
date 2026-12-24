// routes.mjs — loopback routes of the Shutterstock run (2026-12-23):
//   POST /shutter-web/start   { category, files: [{ name, description, keywords }], stopBeforeSubmit, vision }  → { runId } at once
//   POST /shutter-web/counts   { vision }  → { runId }: files in Pending and in Not submitted (looks only)
//   GET  /shutter-web/progress?runId=…   the live progress and, at the end, the result
//   POST /shutter-web/cancel { runId } · /shutter-web/show · /shutter-web/close
// The log of the helper never sees a name or a word of it (../webdriver/runroutes.mjs).

import { canRead } from "../webdriver/ocr.mjs";
import { parsedBody, runRoutes } from "../webdriver/runroutes.mjs";
import { openShutterBrowser } from "./browser.mjs";
import { createShutterRuns } from "./run.mjs";

export { shutterWebHealth } from "./browser.mjs";

/** Every icon of a big folder with its texts; 1 300 icons are about 1 MB. */
const MAX_BODY = 16 * 1024 * 1024;
const MAX_FILES = 20_000;
/** Shutterstock's own length of a description. */
const MAX_DESCRIPTION = 1024;
/** How often the page is read; the end-to-end test asks faster, and its page needs no long waits. */
const pollMs = Number(process.env.SHUTTER_WEB_POLL_MS);
const runs = createShutterRuns({ open: () => openShutterBrowser(), timing: pollMs > 0 ? { pollMs, emptyMs: pollMs * 20, arriveMs: pollMs * 40 } : {} });

export const shutterWebBusy = () => runs.holds();

const isText = (value, max) => typeof value === "string" && value.trim() !== "" && value.length <= max;

function fileOf(raw) {
  if (!isText(raw?.name, 255) || !isText(raw.description, MAX_DESCRIPTION) || !Array.isArray(raw.keywords)) return null;
  const keywords = raw.keywords.filter((w) => isText(w, 100));
  return { name: raw.name, description: raw.description.trim(), keywords };
}

const BLIND = "vision needs Windows 10 or 11: its own text recognition reads the page";

/** The look of ⏱ Auto upload: nothing but how to look. */
export function parseCounts(text) {
  const raw = parsedBody(text);
  if (raw === null) return { ok: false, reason: "the request body is not a JSON object" };
  if (raw.vision === true && !canRead()) return { ok: false, reason: BLIND };
  return { ok: true, want: { job: "shutter-counts", vision: raw.vision === true } };
}

/** What a request may ask for, or why it is refused. */
export function parseStart(text) {
  const raw = parsedBody(text);
  if (raw === null) return { ok: false, reason: "the request body is not a JSON object" };
  if (!isText(raw.category, 60)) return { ok: false, reason: "no Shutterstock category was chosen" };
  // The texts are for files that miss theirs on Shutterstock; without an open folder there are none.
  if (!Array.isArray(raw.files) || raw.files.length > MAX_FILES) return { ok: false, reason: "the list of the texts is missing" };
  const files = raw.files.map(fileOf);
  if (files.includes(null)) return { ok: false, reason: "a file of the list has no title" };
  if (raw.vision === true && !canRead()) return { ok: false, reason: BLIND };
  return { ok: true, want: { category: raw.category, files, stopBeforeSubmit: raw.stopBeforeSubmit === true, vision: raw.vision === true } };
}

export const handleShutterWeb = runRoutes(runs, "/shutter-web/", { start: parseStart, counts: parseCounts }, MAX_BODY);
