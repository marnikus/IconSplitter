// createdtime.ts — WHEN a row's artwork came into being, one rule for every list (2026-11-02 for Generate SVG's
// "SVG created" order; 2026-12-29 shared with the Created filter and sort of SVG to upload, Upload and the
// builder's Final artboards, docs/current/sor/list-created-range.md). Pure (RULE 3/8).
import type { SvgVersion } from "./svgmodel";

/** An ISO text as epoch ms; null when there is none or it is not a real date. */
export function timeOf(value: string | null | undefined): number | null {
  const time = value === null || value === undefined ? NaN : Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

/** The first parseable timestamp, or null when none of them is a real date. */
export function firstTime(values: readonly (string | null)[]): number | null {
  for (const value of values) {
    const time = timeOf(value);
    if (time !== null) return time;
  }
  return null;
}

/** A scan fingerprint is `size:mtime` in epoch ms ("missing" carries no time). */
export function fingerprintTime(fingerprint: string): number | null {
  const at = fingerprint.lastIndexOf(":");
  if (at < 0) return null;
  const time = Number(fingerprint.slice(at + 1));
  return Number.isFinite(time) && time > 0 ? time : null;
}

/**
 * When the shown SVG was created: the file's OWN time when it was found on disk,
 * else when the run that wrote it finished, else when it was requested. This is
 * what "SVG created" sorts by, so a version registered today from an artwork made
 * last year sorts as last year's work, not as new.
 */
export function svgCreatedAtOf(v: SvgVersion | null): number | null {
  if (v === null) return null;
  return firstTime([v.fileTime ?? null, v.completedAt, v.requestedAt]);
}

export type CreatedOrder = "newest" | "oldest";

/** The created sort of a list's Sort select (SVG to upload, Upload, Final artboards): one pair of keys for all. */
export type CreatedSort = "created-newest" | "created-oldest";

export const CREATED_SORT_OPTIONS: ReadonlyArray<readonly [CreatedSort, string]> = [
  ["created-newest", "Newest created first"], ["created-oldest", "Oldest created first"],
];

export const isCreatedSort = (value: unknown): value is CreatedSort => value === "created-newest" || value === "created-oldest";

export const createdOrderOf = (sort: CreatedSort): CreatedOrder => (sort === "created-newest" ? "newest" : "oldest");

/** Newest or oldest first; a row with no time is last both ways; equal = 0, so a stable sort keeps the order before. */
export function compareCreated(a: number | null, b: number | null, order: CreatedOrder): number {
  if (a === null || b === null) return Number(a === null) - Number(b === null);
  return order === "newest" ? b - a : a - b;
}
