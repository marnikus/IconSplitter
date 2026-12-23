// adobewebclient.ts — the loopback helper's /adobe-web routes (2026-12-22): start
// an Adobe Stock run (submit tab New, read why files were declined, or count the
// files in review), look at it, cancel it. Only the three answers, or a number of files, travel; no
// sign-in ever passes through the app. Every answer is checked before it is used.

import { HELPER_FIX_HINT, helperBase } from "../helperurl";
import { isRecord } from "../isrecord";
import type { DeclinedFile } from "./declined";

/** "yes" ticks Adobe's AI box for all files; "keep" never touches it (new files have it off). */
export type AdobeAi = "yes" | "keep";
export interface AdobeWant { category: string; ai: AdobeAi; stopBeforeSubmit: boolean }

export interface AdobeLive {
  phase: string; round: number; total: number | null; onPage: number; submitted: number; shortened: number; stuck: number; name: string;
  /** Files looked at in tab Not accepted. */
  checked: number;
  /** It waits for the person (sign-in, human check), up to this time; null = it works. */
  waitUntil: number | null;
}
export interface AdobeLeft { id: string; name: string; reason: string }
export interface AdobeEnd {
  ok: boolean; code: string; reason: string; submitted: number; shortened: number; submits: number; tried: number | null; unsure: number; stuck: AdobeLeft[];
  /** A test run: everything but the last Submit. */
  trial: boolean;
  /** Steps the helper saw proven on the page; null from a helper that does not tell them. */
  steps: string[] | null;
  /** Files in tab New at the last look; null = not known. */
  inNew: number | null;
  /** Only the reading of tab Not accepted has it. */
  check?: DeclinedCheck;
  /** Only the look at In review and New has it. */
  counts?: AdobeCounts;
}
/** What a run is for: sending tab New to review, reading tab Not accepted, or counting In review and New. */
export type AdobeJob = "submit" | "declined" | "counts";
/** Files in the two tabs, null = not read; `blocked` = why this account may not submit now. */
export interface AdobeCounts { inReview: number | null; inNew: number | null; blocked: string | null }
/** Tab Not accepted: files looked at, Adobe's own total, files without an answer. */
export interface DeclinedCheck { checked: number; total: number | null; unread: number; files: DeclinedFile[] }
export interface AdobeRunView { runId: string; job: AdobeJob; ended: boolean; live: AdobeLive | null; end: AdobeEnd | null }

export type AdobeStart = { ok: true; runId: string } | { ok: false; reason: string; runId: string | null };
export type AdobeLook = { ok: true; run: AdobeRunView | null } | { ok: false; reason: string };

const DOWN = `the local helper does not answer — ${HELPER_FIX_HINT}`;
const OLD = `the local helper is older than this feature — restart it (${HELPER_FIX_HINT})`;

const num = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0);
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const numOrNull = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? num(value) : null);

function liveOf(raw: unknown): AdobeLive | null {
  if (!isRecord(raw)) return null;
  return {
    phase: text(raw.phase), round: num(raw.round), total: numOrNull(raw.total), onPage: num(raw.onPage), submitted: num(raw.submitted),
    shortened: num(raw.shortened), stuck: num(raw.stuck), name: text(raw.name), checked: num(raw.checked), waitUntil: numOrNull(raw.waitUntil),
  };
}

function declinedFileOf(raw: Record<string, unknown>): DeclinedFile {
  const date = text(raw.date);
  return {
    id: text(raw.id).slice(0, 40), name: text(raw.name).slice(0, 255), date: Number.isFinite(Date.parse(date)) ? date : null,
    cause: Number.isInteger(raw.cause) ? raw.cause as number : null, label: text(raw.label).slice(0, 200),
  };
}

function checkOf(raw: Record<string, unknown>): DeclinedCheck {
  const files = (Array.isArray(raw.files) ? raw.files : []).filter(isRecord).map(declinedFileOf).filter((f) => f.name !== "");
  return { checked: num(raw.checked), total: numOrNull(raw.total), unread: num(raw.unread), files };
}

const countsOf = (raw: Record<string, unknown>): AdobeCounts =>
  ({ inReview: numOrNull(raw.inReview), inNew: numOrNull(raw.inNew), blocked: text(raw.blocked) || null });

function endOf(raw: unknown, job: AdobeJob): AdobeEnd | null {
  if (!isRecord(raw)) return null;
  const stuck = (Array.isArray(raw.stuck) ? raw.stuck : []).filter(isRecord)
    .map((s) => ({ id: text(s.id), name: text(s.name), reason: text(s.reason) }));
  return {
    ok: raw.ok === true, code: text(raw.code), reason: text(raw.reason).slice(0, 300), submitted: num(raw.submitted), shortened: num(raw.shortened),
    submits: num(raw.submits), tried: numOrNull(raw.tried), unsure: num(raw.unsure), stuck,
    trial: raw.trial === true, steps: Array.isArray(raw.steps) ? raw.steps.filter((s) => typeof s === "string") : null, inNew: numOrNull(raw.inNew),
    ...(job === "declined" ? { check: checkOf(raw) } : {}), ...(job === "counts" ? { counts: countsOf(raw) } : {}),
  };
}

async function ask(bridgeUrl: string, path: string, body?: unknown): Promise<{ status: number; body: Record<string, unknown> } | null> {
  try {
    const res = await fetch(`${helperBase(bridgeUrl)}/adobe-web/${path}`, body === undefined ? undefined
      : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const raw: unknown = await res.json().catch(() => null);
    return { status: res.status, body: isRecord(raw) ? raw : {} };
  } catch {
    return null;
  }
}

/** Sends everything in tab New to review. */
export const startAdobeRun = (bridgeUrl: string, want: AdobeWant): Promise<AdobeStart> => start(bridgeUrl, "start", want);
/** Reads why the newest `count` files of tab Not accepted were declined. */
export const startDeclinedCheck = (bridgeUrl: string, count: number): Promise<AdobeStart> => start(bridgeUrl, "declined", { count });

/** Reads how many files are in review and in tab New. */
export const startAdobeCounts = (bridgeUrl: string): Promise<AdobeStart> => start(bridgeUrl, "counts", {});

/** Starts a run. One already working (another tab started it) is named, so it can be followed. */
async function start(bridgeUrl: string, path: string, want: unknown): Promise<AdobeStart> {
  const got = await ask(bridgeUrl, path, want);
  if (got === null) return { ok: false, reason: DOWN, runId: null };
  if (got.status === 404) return { ok: false, reason: OLD, runId: null };
  const runId = text(got.body.runId);
  if (got.status === 200 && runId !== "") return { ok: true, runId };
  return { ok: false, reason: text(got.body.reason) || `the local helper answered HTTP ${got.status}`, runId: runId || null };
}

/** The run by its name: null once the helper no longer knows it (it was restarted). */
export async function lookAtAdobeRun(bridgeUrl: string, runId: string): Promise<AdobeLook> {
  const got = await ask(bridgeUrl, `progress?runId=${encodeURIComponent(runId)}`);
  if (got === null || got.status !== 200) return { ok: false, reason: got?.status === 404 ? OLD : DOWN };
  const run = got.body.run;
  if (!isRecord(run)) return { ok: true, run: null };
  const job: AdobeJob = run.job === "declined" || run.job === "counts" ? run.job : "submit";
  return { ok: true, run: { runId: text(run.runId), job, ended: run.state === "ended", live: liveOf(run.progress), end: endOf(run.result, job) } };
}

/** Brings the run's browser window to the front. */
export async function showAdobeWindow(bridgeUrl: string): Promise<void> {
  await ask(bridgeUrl, "show", {});
}

export async function cancelAdobeRun(bridgeUrl: string, runId: string): Promise<void> {
  await ask(bridgeUrl, "cancel", { runId });
}
