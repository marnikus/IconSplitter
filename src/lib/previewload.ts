// previewload.ts — the one bar for the small reads lists make for their
// pictures (RULE 28, 2026-12-15): a row's thumbnail, its SVG preview, a history
// tile. Each is one file, but a list asks for dozens to hundreds at once after
// a scan, a scroll or a filter — so they are counted together:
// "Loading previews · N of M" at the top of the app, while they take longer
// than a moment. Every tab's tiles go through `trackPreviewRead`.
import { pooledFileLoad } from "./fileload";

export const PREVIEW_READ_DELAY_MS = 250;

/** Wraps one preview read; the result (or the failure) passes through unchanged. */
export const trackPreviewRead = pooledFileLoad("previews", "Loading previews", PREVIEW_READ_DELAY_MS);
