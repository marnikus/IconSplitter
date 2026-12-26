// stockuploadlog.ts — the "Stock upload" tab's log vocabulary.
//
// The tab has no log of its own: the shell's docked log is the one activity log,
// and this module is its only writer. Every entry names the file (or the target)
// and the outcome, and the returned spec has NO `data` field — no metadata text,
// no credentials, no image bytes can travel. The live counters stay on the
// panel's progress line; the log keeps the trail of what actually happened.

import type { LogSpec } from "../lib/log";

export const STOCKUPLOAD_FEATURE = "stockupload";

/** The CLOSED set of actions the tab may emit, in one place for the lock test. */
export const STOCKUPLOAD_LOG_ACTIONS = [
  "run-started", "uploaded", "failed", "page-reloaded", "batch-submitted", "batch-ready", "batch-split",
  "run-finished", "adobe-run-started", "adobe-run-finished", "auto-upload",
  "shutterstock-run-started", "shutterstock-run-finished", "123rf-run-started", "123rf-run-finished",
  "creative-run-started", "creative-run-finished", "creative-titles",
] as const;

export type StockUploadLogAction = (typeof STOCKUPLOAD_LOG_ACTIONS)[number];

/** A spec with no data field: everything worth saying is in `detail`. */
export type StockUploadLogSpec = Omit<LogSpec, "data" | "feature" | "action"> & {
  feature: typeof STOCKUPLOAD_FEATURE;
  action: StockUploadLogAction;
};

/** The run is starting: how many files, to which sites. */
export function runStartedSpec(input: { targets: readonly string[]; files: number }): StockUploadLogSpec {
  const where = input.targets.length > 0 ? ` to ${input.targets.join(", ")}` : "";
  return {
    level: "info", feature: STOCKUPLOAD_FEATURE, action: "run-started",
    ids: { files: input.files },
    detail: `upload started: ${input.files} file(s)${where}`,
  };
}

/** ✔ Adobe submit started: what is asked for, never a file or anything of the account. */
export function adobeStartedSpec(input: { trial: boolean }): StockUploadLogSpec {
  return {
    level: "info", feature: STOCKUPLOAD_FEATURE, action: "adobe-run-started",
    detail: input.trial ? "Adobe Stock test run started: every step but the last Submit" : "Adobe Stock submit started for tab New",
  };
}

/** ✔ Adobe submit ended: the counts of its bar. */
export function adobeFinishedSpec(input: { ok: boolean; submitted: number; left: number; detail: string }): StockUploadLogSpec {
  return {
    level: input.ok ? "info" : "warn", feature: STOCKUPLOAD_FEATURE, action: "adobe-run-finished",
    ids: { submitted: input.submitted, left: input.left }, detail: `Adobe Stock: ${input.detail}`,
  };
}

/** ✔ Shutterstock submit started. */
export function shutterStartedSpec(input: { trial: boolean; vision: boolean }): StockUploadLogSpec {
  const how = input.vision ? ", by vision" : "";
  return {
    level: "info", feature: STOCKUPLOAD_FEATURE, action: "shutterstock-run-started",
    detail: input.trial ? `Shutterstock test run started${how}: every step but Submit` : `Shutterstock submit started${how} for tab Not submitted`,
  };
}

/** ✔ Shutterstock submit ended: counts only, never a file name. */
export function shutterFinishedSpec(input: { ok: boolean; submitted: number; left: number; detail: string }): StockUploadLogSpec {
  return {
    level: input.ok ? "info" : "warn", feature: STOCKUPLOAD_FEATURE, action: "shutterstock-run-finished",
    ids: { submitted: input.submitted, left: input.left }, detail: `Shutterstock: ${input.detail}`,
  };
}

/** ✔ 123RF submit started. */
export function rf123StartedSpec(input: { trial: boolean }): StockUploadLogSpec {
  return {
    level: "info", feature: STOCKUPLOAD_FEATURE, action: "123rf-run-started",
    detail: input.trial ? "123RF test run started: every step but Submit" : "123RF submit started: from its FTP folder to review",
  };
}

/** ✔ 123RF submit ended: counts only, never a file name. */
export function rf123FinishedSpec(input: { ok: boolean; submitted: number; left: number; detail: string }): StockUploadLogSpec {
  return {
    level: input.ok ? "info" : "warn", feature: STOCKUPLOAD_FEATURE, action: "123rf-run-finished",
    ids: { submitted: input.submitted, left: input.left }, detail: `123RF: ${input.detail}`,
  };
}

/** Products for Creative Market: how many, and how they are finished. */
export function creativeStartedSpec(input: { count: number; publish: boolean }): StockUploadLogSpec {
  return {
    level: "info", feature: STOCKUPLOAD_FEATURE, action: "creative-run-started", ids: { count: input.count },
    detail: `Creative Market: making ${input.count} product(s), ${input.publish ? "published at once" : "saved as draft"}`,
  };
}

/** The products are made, or the run stopped: counts only, never a title. */
export function creativeFinishedSpec(input: { ok: boolean; submitted: number; left: number; detail: string }): StockUploadLogSpec {
  return {
    level: input.ok ? "info" : "warn", feature: STOCKUPLOAD_FEATURE, action: "creative-run-finished",
    ids: { submitted: input.submitted, left: input.left }, detail: `Creative Market: ${input.detail}`,
  };
}

/** Gemini was asked for short titles: how many, never which. */
export function creativeTitlesSpec(input: { asked: number; made: number }): StockUploadLogSpec {
  return {
    level: input.made === input.asked ? "info" : "warn", feature: STOCKUPLOAD_FEATURE, action: "creative-titles",
    ids: { asked: input.asked, made: input.made }, detail: `Creative Market: Gemini wrote ${input.made} of ${input.asked} short title(s)`,
  };
}

/** ✕ Adobe declined started: how many images back. */
export function declinedStartedSpec(input: { count: number }): StockUploadLogSpec {
  return {
    level: "info", feature: STOCKUPLOAD_FEATURE, action: "adobe-run-started",
    ids: { count: input.count }, detail: `Adobe Stock: checking the last ${input.count} image(s) of tab Not accepted`,
  };
}

/** ✕ Adobe declined ended: counts only, never a file name. */
export function declinedFinishedSpec(input: { ok: boolean; checked: number; found: number; detail: string }): StockUploadLogSpec {
  return {
    level: input.ok ? "info" : "warn", feature: STOCKUPLOAD_FEATURE, action: "adobe-run-finished",
    ids: { checked: input.checked, found: input.found }, detail: `Adobe Stock: ${input.detail}`,
  };
}

/** ⏱ Auto upload: what its last step found or did, as its line says it. */
export function autoUploadSpec(input: { stock: string; err: boolean; text: string }): StockUploadLogSpec {
  return { level: input.err ? "warn" : "info", feature: STOCKUPLOAD_FEATURE, action: "auto-upload", detail: `Auto upload · ${input.stock}: ${input.text}` };
}

/** One file Getty (or the FTPS/SFTP site) took. */
export function uploadedSpec(input: { target: string; file: string }): StockUploadLogSpec {
  return {
    level: "info", feature: STOCKUPLOAD_FEATURE, action: "uploaded",
    ids: { target: input.target, file: input.file },
    detail: `${input.target} · ${input.file} uploaded`,
  };
}

/** One file did not upload, with the reason — never a silent counter. */
export function failedSpec(input: { target: string; file: string; reason: string }): StockUploadLogSpec {
  return {
    level: "error", feature: STOCKUPLOAD_FEATURE, action: "failed",
    ids: { target: input.target, file: input.file },
    detail: `${input.target} · ${input.file} failed — ${input.reason}`,
  };
}

/**
 * One Getty request was too big for the helper (or was dropped): the same icons
 * travel as two smaller batches, so no file is lost to the size of one body.
 */
export function batchSplitSpec(input: { target: string; note: string }): StockUploadLogSpec {
  return {
    level: "warn", feature: STOCKUPLOAD_FEATURE, action: "batch-split",
    ids: { target: input.target }, detail: `${input.target}: ${input.note}`,
  };
}

/** The page had to be reloaded to get the upload moving again. */
export function pageReloadedSpec(input: { target: string; reloads: number }): StockUploadLogSpec {
  return {
    level: "warn", feature: STOCKUPLOAD_FEATURE, action: "page-reloaded",
    ids: { target: input.target, reloads: input.reloads },
    detail: `${input.target}: no progress for 30 s — page reloaded (${input.reloads})`,
  };
}

/** Getty accepted the batch; the icons are submitted. */
export function batchSubmittedSpec(target: string): StockUploadLogSpec {
  return {
    level: "info", feature: STOCKUPLOAD_FEATURE, action: "batch-submitted",
    ids: { target }, detail: `${target}: batch submitted`,
  };
}

/**
 * Getty has no Complete/Submit control on this batch and every file carries its
 * "Ready to submit" icon — the run is finished, so this is an info line, not an
 * error on a job that was actually done.
 */
export function batchReadySpec(input: { target: string; files: number }): StockUploadLogSpec {
  return {
    level: "info", feature: STOCKUPLOAD_FEATURE, action: "batch-ready",
    ids: { target: input.target, files: input.files },
    detail: `${input.target}: ${input.files} file(s) ready to submit — Getty has no Complete button on this batch`,
  };
}

/** One line for the whole run: counts first, the run's error after it. */
export function runFinishedSpec(summary: {
  uploaded: number; failed: number; cancelled: boolean; lastError: string | null;
}): StockUploadLogSpec {
  const head = summary.cancelled
    ? `stopped after ${summary.uploaded} file(s) uploaded, ${summary.failed} failed`
    : `${summary.uploaded} file(s) uploaded, ${summary.failed} failed`;
  const level = summary.cancelled ? "warn" : summary.failed > 0 || summary.lastError !== null ? "error" : "info";
  return {
    level, feature: STOCKUPLOAD_FEATURE, action: "run-finished",
    ids: { uploaded: summary.uploaded, failed: summary.failed },
    detail: summary.lastError === null ? head : `${head} — ${summary.lastError}`,
  };
}

/** 1 when a poll saw the helper reload the page since the last one, else null. */
export function reloadNoteOf(previous: number, current: number): number | null {
  return current > previous ? current : null;
}
