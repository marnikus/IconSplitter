// autotimes.ts — when ⏱ Auto upload may upload to a stock (2026-12-24, user: "uploading
// only if it is 21:00 Monday – Thursday 23:59"; docs/current/sor/stock-upload-auto.md).
// From one day and time to another, without a break — or, `daily`, on those days only
// between the two times. Always this computer's clock. Pure.

import { isRecord } from "../lib/isrecord";

/** Days as JavaScript counts them: 0 = Sunday. Times "HH:MM"; the last minute belongs to it. */
export interface AutoTimes { fromDay: number; from: string; toDay: number; to: string; daily: boolean }
export const DEFAULT_TIMES: AutoTimes = { fromDay: 1, from: "21:00", toDay: 4, to: "23:59", daily: false };
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

const DAY_MIN = 24 * 60;
const minutes = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const isTime = (raw: unknown): raw is string => typeof raw === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw);
const isDay = (raw: unknown): raw is number => typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw < 7;

/** Null = no window, or not a whole one: then any time is right. */
export function parseTimes(raw: unknown): AutoTimes | null {
  if (!isRecord(raw)) return null;
  const { fromDay, from, toDay, to, daily } = raw;
  return isDay(fromDay) && isTime(from) && isDay(toDay) && isTime(to) ? { fromDay, from, toDay, to, daily: daily === true } : null;
}

/** Is `x` from `a` to `b`, both included, on a circle (a week, a day)? */
const between = (x: number, a: number, b: number): boolean => (a <= b ? a <= x && x <= b : x >= a || x <= b);

export function isOpen({ fromDay, from, toDay, to, daily }: AutoTimes, at: number): boolean {
  const now = new Date(at), day = now.getDay(), minute = now.getHours() * 60 + now.getMinutes();
  const start = minutes(from), end = minutes(to);
  if (!daily) return between(day * DAY_MIN + minute, fromDay * DAY_MIN + start, toDay * DAY_MIN + end);
  if (!between(minute, start, end)) return false;
  const evening = start > end && minute <= end ? (day + 6) % 7 : day; // after midnight it is still the evening before
  return between(evening, fromDay, toDay);
}

/** `at` when it is open then, else the next moment it opens. */
export function opensAt(times: AutoTimes, at: number): number {
  if (isOpen(times, at)) return at;
  const now = new Date(at), start = minutes(times.from);
  for (let i = 0; i <= 7; i++) {
    const opens = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, 0, start).getTime();
    if (opens > at && isOpen(times, opens)) return opens;
  }
  return at + 60 * 60_000; // an hour the clock change skips: asked again
}

export function timesWords({ fromDay, from, toDay, to, daily }: AutoTimes): string {
  if (!daily) return `${DAYS[fromDay]} ${from} – ${DAYS[toDay]} ${to}`;
  return fromDay === toDay ? `${DAYS[fromDay]}, ${from} – ${to}` : `${DAYS[fromDay]} – ${DAYS[toDay]}, each day ${from} – ${to}`;
}
