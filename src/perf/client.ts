// perf/client.ts — what the page tells and asks the helper about the performance (2026-12-25,
// docs/current/sor/performance.md; the other side: tools/bridge/perf/routes.mjs). Nothing here throws; an answer that is
// not one is no numbers, never wrong ones (RULE 13).
import { isRecord } from "../lib/isrecord";
import { ask, type LibraryAnswer } from "../lib/library/client";
import { loadBridgeConfig } from "../upload/configstore";
import type { PageReport } from "./pagework";

type Num = number | null;
export interface PerfOverload { part: "cpu" | "gpu"; from: number; to: number; byApp: boolean; load: number; app: number }
/** The load of the last five seconds: the whole PC, and the app's own part of it. */
export interface PerfLoad {
  cpu: Num; gpu: Num; gmem: Num; ram: Num; disk: Num; diskBytes: Num; temp: Num; watts: Num;
  app: { cpu: Num; gpu: Num; gmem: Num; ram: Num };
  overload: { part: "cpu" | "gpu"; load: number; app: Num; byApp: boolean } | null;
}
export interface PerfAnswer { paused: boolean; known: boolean; live: PerfLoad | null; totals: { gmem: Num; ram: Num } }
export type PerfSide = Record<string, Num>;
export interface PerfCompare { mark: number; minutes: number; before: PerfSide | null; after: PerfSide | null; jobs: Record<string, { before: Num; after: Num }> }
export interface PerfUpdate { at: number; version: string; title: string }
export interface PerfJob { at: number; name: string; items: number; seconds: number }
export interface PerfHistory {
  since: Num; paused: boolean;
  history: { from: number; to: number; step: number; columns: string[]; rows: Array<Array<number | string | null>> };
  overloads: PerfOverload[]; week: PerfOverload[]; jobs: PerfJob[]; lastJobs: Record<string, { at: number; items: number; seconds: number }>;
  updates: PerfUpdate[]; compare: PerfCompare | null;
}
export interface PerfQuestion { hours: number | null; used: boolean; points: number; mark: number | null }
export type PerfAsk = (route: string, body: unknown) => Promise<LibraryAnswer<unknown>>;

/** The page's goodbye. */
export const LEFT = "/perf/left";
export const askPerf: PerfAsk = (route, body) => ask(route, body, loadBridgeConfig().url, route === LEFT);

const isNum = (v: unknown): v is Num => v === null || (typeof v === "number" && Number.isFinite(v));
const allNum = (v: unknown, keys: readonly string[]): boolean => isRecord(v) && keys.every((k) => isNum(v[k]));

function loadOf(v: unknown): PerfLoad | null {
  if (!isRecord(v) || !allNum(v, ["cpu", "gpu", "gmem", "ram", "disk", "diskBytes", "temp"]) || !allNum(v.app, ["cpu", "gpu", "gmem", "ram"])) return null;
  return v as unknown as PerfLoad;
}

/** One report; the answer is the load now. */
export async function sendBeat(page: string, front: boolean, report: PageReport, send: PerfAsk = askPerf): Promise<LibraryAnswer<PerfAnswer>> {
  const got = await send("/perf/beat", { page, front, ...report });
  if (!got.ok) return got;
  const v = isRecord(got.value) ? got.value : {};
  const totals = isRecord(v.totals) ? v.totals : {};
  return { ok: true, value: { paused: v.paused === true, known: v.known === true, live: loadOf(v.live), totals: { gmem: isNum(totals.gmem) ? totals.gmem ?? null : null, ram: isNum(totals.ram) ? totals.ram ?? null : null } } };
}

function isHistory(v: unknown): v is PerfHistory {
  return isRecord(v) && isRecord(v.history) && Array.isArray(v.history.columns) && Array.isArray(v.history.rows)
    && [v.overloads, v.week, v.jobs, v.updates].every(Array.isArray) && isRecord(v.lastJobs);
}

export async function perfHistory(q: PerfQuestion): Promise<LibraryAnswer<PerfHistory>> {
  const got = await askPerf("/perf/history", q);
  if (!got.ok) return got;
  return isHistory(got.value) ? { ok: true, value: got.value } : { ok: false, reason: "the helper's answer could not be read" };
}

export const setPerfPaused = (paused: boolean): Promise<LibraryAnswer<unknown>> => askPerf("/perf/pause", { paused });
