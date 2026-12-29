// createdrange.ts — the "Created" From–to filter of SVG to upload, Upload and the builder's Final artboards
// (2026-12-29, user: "add in tabs new sorting option (date creating - range to sort group of created icons)";
// docs/current/sor/list-created-range.md). Local calendar days `YYYY-MM-DD`, both ends inclusive, null = open.
// A row with no time is in no range, and shown while the range is "any". Stored values are parsed here
// (RULE 13): anything unknown is no range, an invalid end alone is dropped, From after To is SWAPPED. Pure.
import { isRecord } from "./isrecord";

export interface CreatedRange { from: string | null; to: string | null }

export const ANY_CREATED: CreatedRange = { from: null, to: null };

export type CreatedPick = "today" | "yesterday" | "last7" | "last30" | "month" | "all";

export const CREATED_PICKS: ReadonlyArray<readonly [CreatedPick, string]> = [
  ["today", "Today"], ["yesterday", "Yesterday"], ["last7", "Last 7 days"], ["last30", "Last 30 days"], ["month", "This month"], ["all", "All time"],
];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n: number) => String(n).padStart(2, "0");

/** The local calendar day of a time, `YYYY-MM-DD`. */
export function dayOf(time: number | Date): string {
  const d = new Date(time);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** A real calendar day written `YYYY-MM-DD` (not 2026-02-30). */
function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  return dayOf(new Date(y, m - 1, d)) === value;
}

export function parseCreatedRange(raw: unknown): CreatedRange {
  if (!isRecord(raw)) return { ...ANY_CREATED };
  const from = isDay(raw.from) ? raw.from : null;
  const to = isDay(raw.to) ? raw.to : null;
  return from !== null && to !== null && from > to ? { from: to, to: from } : { from, to };
}

/**
 * One end typed in the popover: that end wins. A From after To moves To to it, a To before From moves From to it
 * (the swap is only for stored values: while typing it would turn 1–5 → From 10 → To 15 into 5–15). Not a day = open.
 */
export function editRange(r: CreatedRange, end: "from" | "to", day: string | null): CreatedRange {
  const value = isDay(day) ? day : null;
  if (end === "from") return { from: value, to: value !== null && r.to !== null && value > r.to ? value : r.to };
  return { from: value !== null && r.from !== null && value < r.from ? value : r.from, to: value };
}

export const isAnyCreated =(r: CreatedRange): boolean => r.from === null && r.to === null;

/** Is this time on one of the range's days? `YYYY-MM-DD` texts compare as the days do. */
export function inCreatedRange(time: number | null, r: CreatedRange): boolean {
  if (isAnyCreated(r)) return true;
  if (time === null) return false;
  const day = dayOf(time);
  return (r.from === null || day >= r.from) && (r.to === null || day <= r.to);
}

const daysBefore = (now: Date, n: number) => dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
const lastDays = (now: Date, n: number): CreatedRange => ({ from: daysBefore(now, n - 1), to: daysBefore(now, 0) });

/** A quick pick as days, counted back from `now` (today is one of the days). */
export function pickRange(pick: CreatedPick, now: Date): CreatedRange {
  switch (pick) {
    case "today": return lastDays(now, 1);
    case "yesterday": return { from: daysBefore(now, 1), to: daysBefore(now, 1) };
    case "last7": return lastDays(now, 7);
    case "last30": return lastDays(now, 30);
    case "month": return { from: dayOf(new Date(now.getFullYear(), now.getMonth(), 1)), to: daysBefore(now, 0) };
    default: return { ...ANY_CREATED };
  }
}

const parts = (day: string) => { const [y, m, d] = day.split("-").map(Number); return { y, m: MONTHS[m - 1], d }; };
const dayText = (day: string) => { const p = parts(day); return `${p.d} ${p.m} ${p.y}`; };

/** "20–28 Dec 2026", "20 Nov – 28 Dec 2026" or "20 Nov 2025 – 28 Dec 2026": the shared part said once. */
function spanText(from: string, to: string): string {
  const a = parts(from), b = parts(to);
  if (a.y !== b.y) return `${dayText(from)} – ${dayText(to)}`;
  return a.m === b.m ? `${a.d}–${b.d} ${b.m} ${b.y}` : `${a.d} ${a.m} – ${b.d} ${b.m} ${b.y}`;
}

/** The button's words and the history line: "Created: any", "Created: today", "Created: 20–28 Dec 2026". */
export function createdLabel(r: CreatedRange, now: Date): string {
  if (r.from === null && r.to === null) return "Created: any";
  if (r.from === null) return `Created: until ${dayText(r.to as string)}`;
  if (r.to === null) return `Created: from ${dayText(r.from)}`;
  if (r.from !== r.to) return `Created: ${spanText(r.from, r.to)}`;
  if (r.from === daysBefore(now, 0)) return "Created: today";
  return r.from === daysBefore(now, 1) ? "Created: yesterday" : `Created: ${dayText(r.from)}`;
}
