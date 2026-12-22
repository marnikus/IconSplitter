// adobewebclient.ts — the loopback helper's /adobe-web routes (2026-12-22): start
// the Adobe Stock run, look at it, cancel it. Only the answers and the names of
// the files made by hand travel; no sign-in ever passes through the app. Every answer is checked before it is used.

import { HELPER_FIX_HINT, helperBase } from "../helperurl";
import { isRecord } from "../isrecord";

export const ADOBE_AI_ANSWERS = ["yes", "no", "keep"] as const;
export type AdobeAi = (typeof ADOBE_AI_ANSWERS)[number];
export interface AdobeWant {
  category: string; ai: AdobeAi; stopBeforeSubmit: boolean;
  /** Files made by hand (handmade.ts): with "yes" they alone go without Adobe's AI box. */
  byHand?: string[];
}

export interface AdobeLive {
  phase: string; round: number; total: number | null; onPage: number; submitted: number; shortened: number; stuck: number; name: string;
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
  /** Files whose AI box is off because they were made by hand; null = none were named, or an older helper. */
  byHand: Array<{ id: string; name: string }> | null;
}
export interface AdobeRunView { runId: string; ended: boolean; live: AdobeLive | null; end: AdobeEnd | null }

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
    shortened: num(raw.shortened), stuck: num(raw.stuck), name: text(raw.name),
  };
}

function endOf(raw: unknown): AdobeEnd | null {
  if (!isRecord(raw)) return null;
  const stuck = (Array.isArray(raw.stuck) ? raw.stuck : []).filter(isRecord)
    .map((s) => ({ id: text(s.id), name: text(s.name), reason: text(s.reason) }));
  return {
    ok: raw.ok === true, code: text(raw.code), reason: text(raw.reason).slice(0, 300), submitted: num(raw.submitted), shortened: num(raw.shortened),
    submits: num(raw.submits), tried: numOrNull(raw.tried), unsure: num(raw.unsure), stuck,
    trial: raw.trial === true, steps: Array.isArray(raw.steps) ? raw.steps.filter((s) => typeof s === "string") : null, inNew: numOrNull(raw.inNew),
    byHand: Array.isArray(raw.byHand) ? raw.byHand.filter(isRecord).map((f) => ({ id: text(f.id), name: text(f.name) })) : null,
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

/** Starts the run. A run already working (another tab started it) is named, so it can be followed. */
export async function startAdobeRun(bridgeUrl: string, want: AdobeWant): Promise<AdobeStart> {
  const got = await ask(bridgeUrl, "start", want);
  if (got === null) return { ok: false, reason: DOWN, runId: null };
  if (got.status === 404) return { ok: false, reason: OLD, runId: null };
  const runId = text(got.body.runId);
  if (got.status === 200 && runId !== "") {
    if (num(got.body.byHand) === (want.byHand?.length ?? 0)) return { ok: true, runId };
    await cancelAdobeRun(bridgeUrl, runId); // an older helper would give every file the AI box
    return { ok: false, reason: OLD, runId: null };
  }
  return { ok: false, reason: text(got.body.reason) || `the local helper answered HTTP ${got.status}`, runId: runId || null };
}

/** The run by its name: null once the helper no longer knows it (it was restarted). */
export async function lookAtAdobeRun(bridgeUrl: string, runId: string): Promise<AdobeLook> {
  const got = await ask(bridgeUrl, `progress?runId=${encodeURIComponent(runId)}`);
  if (got === null || got.status !== 200) return { ok: false, reason: got?.status === 404 ? OLD : DOWN };
  const run = got.body.run;
  if (!isRecord(run)) return { ok: true, run: null };
  return { ok: true, run: { runId: text(run.runId), ended: run.state === "ended", live: liveOf(run.progress), end: endOf(run.result) } };
}

export async function cancelAdobeRun(bridgeUrl: string, runId: string): Promise<void> {
  await ask(bridgeUrl, "cancel", { runId });
}
