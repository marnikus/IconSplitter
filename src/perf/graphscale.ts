// perf/graphscale.ts — where a number is drawn in the performance graphs (2026-12-25). Pure: x is a percentage of the
// shown time, y goes from TOP (the scale's end) down to HEIGHT (zero).
import type { Unit } from "./measures";
import { clockText, dateText, dayText, monthText } from "./when";

export const HEIGHT = 40;
const TOP = 4;
const ROUND = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
const LEAST: Record<Unit, number> = { percent: 10, gb: 1, seconds: 1, ms: 50 };

/** The scale's end: a round number not below the highest point. */
export function niceMax(values: readonly (number | null)[], unit: Unit): number {
  const top = values.reduce<number>((a, b) => Math.max(a, b ?? 0), LEAST[unit]);
  const ten = 10 ** Math.floor(Math.log10(top)), nice = (ROUND.find((r) => r * ten >= top - 1e-9) ?? 10) * ten;
  return unit === "percent" ? Math.min(100, nice) : nice;
}

export const xOf = (at: number, from: number, to: number): number => ((at - from) / (to - from)) * 100;
export const yOf = (value: number, max: number): number => HEIGHT - (Math.min(value, max) / max) * (HEIGHT - TOP);

type Point = [x: number, y: number];
const round = (v: number): number => Math.round(v * 100) / 100;

/** The points as pieces of line: where nothing was measured the line ends, and starts again after it. */
export function linesOf(points: ReadonlyArray<readonly [number, number | null]>, { from, to, step, max }: { from: number; to: number; step: number; max: number }): Point[][] {
  const lines: Point[][] = [];
  let last = -Infinity;
  for (const [at, value] of points) {
    if (value === null) continue;
    if (at - last > step * 1.5) lines.push([]);
    lines[lines.length - 1].push([round(xOf(at + step / 2, from, to)), round(yOf(value, max))]);
    last = at;
  }
  return lines;
}

export interface Tick { at: number; label: string }
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR, MOST = 9;

/** Whole steps of the day from its midnight on: 15:40, 15:50 … or 18:00, 21:00, the next day. */
function hourTicks(from: number, to: number, step: number): Tick[] {
  const midnight = new Date(from).setHours(0, 0, 0, 0), ticks: Tick[] = [];
  for (let at = midnight + Math.ceil((from - midnight) / step) * step; at <= to; at += step) {
    ticks.push({ at, label: clockText(at) === "00:00" ? dayText(at) : clockText(at) });
  }
  return ticks;
}

function dayTicks(from: number, to: number, days: number): Tick[] {
  const ticks: Tick[] = [], day = new Date(new Date(from).setHours(24, 0, 0, 0));
  for (; day.getTime() <= to; day.setDate(day.getDate() + days)) ticks.push({ at: day.getTime(), label: days === 1 ? dayText(day.getTime()) : dateText(day.getTime()) });
  const last = ticks[ticks.length - 1];
  if (days === 1 && last !== undefined) last.label = `${last.label} ${dateText(last.at).split(" ")[1]}`;
  return ticks;
}

function monthTicks(from: number, to: number, months: number): Tick[] {
  const start = new Date(from), ticks: Tick[] = [], month = new Date(start.getFullYear(), start.getMonth() + 1, 1);
  for (; month.getTime() <= to; month.setMonth(month.getMonth() + months)) ticks.push({ at: month.getTime(), label: monthText(month.getTime()) });
  return ticks;
}

const least = (steps: readonly number[], span: number): number | undefined => steps.find((s) => span / s <= MOST);

export function ticksOf(from: number, to: number): Tick[] {
  const span = to - from, step = least([5, 10, 15, 30, 60, 180].map((m) => m * MIN), span);
  if (step !== undefined) return hourTicks(from, to, step);
  const days = least([1, 2, 5, 10], span / DAY);
  if (days !== undefined) return dayTicks(from, to, days);
  return monthTicks(from, to, least([1, 2, 3, 6, 12], span / (30.4 * DAY)) ?? 24);
}
