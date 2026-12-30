// adobewebclient.ts — the loopback helper's /adobe-web, /shutter-web, /rf123-web and /creative-web routes (2026-12-22):
// start a run on a stock's website (Adobe: submit tab New, or read why files were declined;
// Shutterstock and 123RF: submit; all three: count the files in review; Creative Market: make products), look at it, cancel it. Only the answers
// of the window travel, for Shutterstock with the icons' titles and keywords, for 123RF with the uploaded files' names; no
// sign-in ever passes through the app. Every answer is checked before it is used.

import { HELPER_FIX_HINT, helperBase } from "../helperurl";
import { isRecord } from "../isrecord";
import { creativeMadeOf, type CreativeMade, type CreativeWant } from "./creativemarket";
import type { DeclinedFile } from "./declined";
import { rf123MarkOf, type Rf123Mark, type Rf123Want } from "./rf123submit";
import type { ShutterWant } from "./shutterstock";

/** "yes" ticks Adobe's AI box for all files; "keep" never touches it (new files have it off). */
export type AdobeAi = "yes" | "keep";
export interface AdobeWant { category: string; ai: AdobeAi; stopBeforeSubmit: boolean }

export interface AdobeLive {
  phase: string; round: number; total: number | null; onPage: number; submitted: number; shortened: number; stuck: number; name: string;
  /** Files looked at in tab Not accepted. */
  checked: number;
  /** Shutterstock: files whose missing texts were filled in. */
  filled?: number;
  /** 123RF: files it took out of its FTP folder. */
  taken?: number;
  /** It waits for the person (sign-in, human check), up to this time; null = it works. */
  waitUntil: number | null;
}
/** `away`: the file is not in the stock's tab at all (123RF: FTP did not give it, or it has not come yet). `unsuccessful`: 123RF lists it so; it still works on it, or not. */
export interface AdobeLeft { id: string; name: string; reason: string; away?: boolean; unsuccessful?: "queue" | "refused" }
/** 123RF: a file of an earlier upload that it still lists as unsuccessful. It is no part of what the run had to send. */
export interface Leftover { name: string; why: string; unsuccessful: "queue" | "refused" }
export interface AdobeEnd {
  ok: boolean; code: string; reason: string; submitted: number; shortened: number; submits: number; tried: number | null; unsure: number; stuck: AdobeLeft[];
  /** A test run: everything but the last Submit. */
  trial: boolean;
  /** Steps the helper saw proven on the page; null from a helper that does not tell them. */
  steps: string[] | null;
  /** Files in tab New at the last look; null = not known. */
  inNew: number | null;
  /** Shutterstock: files filled in, and the pop-ups the person had to answer. */
  filled?: number;
  asked?: string[];
  /** 123RF: files it took out of its FTP folder. */
  taken?: number;
  /** 123RF: icons uploaded from here that waited to be submitted, null = not known; and what the next run must know. */
  due?: number | null;
  settled?: Rf123Mark | null;
  leftover?: Leftover[];
  /** Creative Market: what became of each product, and whether they were to be published. */
  products?: CreativeMade[];
  publish?: boolean;
  /** Only the reading of tab Not accepted has it. */
  check?: DeclinedCheck;
  /** Only the look at In review and New has it. */
  counts?: AdobeCounts;
}
/** What a run is for: on Adobe sending tab New to review, reading tab Not accepted, or counting In review and New; on Shutterstock submitting, or counting Pending and Not submitted; on 123RF from its FTP folder to review, or counting Pending and Draft; on Creative Market making products. */
export type AdobeJob = "submit" | "declined" | "counts" | "shutterstock" | "shutter-counts" | "123rf" | "rf123-counts" | "creative";
/** Each stock's run has its own routes in the helper. */
const BASES: Readonly<Record<AdobeJob, string>> = {
  submit: "adobe-web", declined: "adobe-web", counts: "adobe-web", shutterstock: "shutter-web", "shutter-counts": "shutter-web", "123rf": "rf123-web", "rf123-counts": "rf123-web", creative: "creative-web",
};
const JOBS = Object.keys(BASES) as readonly AdobeJob[];
/** The short look of ⏱ Auto upload. */
export const isCount = (job: AdobeJob): boolean => job === "counts" || job === "shutter-counts" || job === "rf123-counts";
/** Files in review and files not submitted yet, null = not read; `blocked` = why this account may not submit now. */
export interface AdobeCounts { inReview: number | null; inNew: number | null; blocked: string | null }
/** Tab Not accepted: files looked at, Adobe's own total, files without an answer. */
export interface DeclinedCheck { checked: number; total: number | null; unread: number; files: DeclinedFile[] }
export interface AdobeRunView { runId: string; job: AdobeJob; ended: boolean; live: AdobeLive | null; end: AdobeEnd | null }

export type AdobeStart = { ok: true; runId: string } | { ok: false; reason: string; runId: string | null };
export type AdobeLook = { ok: true; run: AdobeRunView | null } | { ok: false; reason: string };

export const HELPER_DOWN = `the local helper does not answer — ${HELPER_FIX_HINT}`;
export const HELPER_OLD = `the local helper is older than this feature — restart it (${HELPER_FIX_HINT})`;

const num = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0);
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const unsuccessfulOf = (raw: unknown): Pick<AdobeLeft, "unsuccessful"> => (raw === "queue" || raw === "refused" ? { unsuccessful: raw } : {});
const numOrNull = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? num(value) : null);

function liveOf(raw: unknown): AdobeLive | null {
  if (!isRecord(raw)) return null;
  return {
    phase: text(raw.phase), round: num(raw.round), total: numOrNull(raw.total), onPage: num(raw.onPage), submitted: num(raw.submitted),
    shortened: num(raw.shortened), stuck: num(raw.stuck), name: text(raw.name), checked: num(raw.checked), waitUntil: numOrNull(raw.waitUntil),
    ...(raw.filled === undefined ? {} : { filled: num(raw.filled) }), ...(raw.taken === undefined ? {} : { taken: num(raw.taken) }),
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

const leftoverOf = (raw: unknown): Leftover[] => (Array.isArray(raw) ? raw : []).filter(isRecord)
  .map((f) => ({ name: text(f.name).slice(0, 255), why: text(f.why).slice(0, 300), unsuccessful: unsuccessfulOf(f.unsuccessful).unsuccessful ?? "refused" as const })).filter((f) => f.name !== "");

/** What only some results have: files filled in or taken in, products made, and what the stock's pop-ups said (with their buttons). */
function ownOf(raw: Record<string, unknown>, job: AdobeJob): Pick<AdobeEnd, "filled" | "taken" | "asked" | "due" | "settled" | "leftover" | "products" | "publish"> {
  if (job !== "shutterstock" && job !== "123rf" && job !== "creative") return {};
  const pressable = (a: Record<string, unknown>) => (Array.isArray(a.buttons) ? a.buttons : []).filter(isRecord).map((b) => text(b.text)).filter((name) => name !== "");
  const asked = (Array.isArray(raw.asked) ? raw.asked : []).filter(isRecord)
    .map((a) => [text(a.text).slice(0, 400), ...pressable(a).map((name) => `[${name}]`)].filter((part) => part !== "").join(" ")).filter((words) => words !== "");
  if (job === "creative") return { asked, products: creativeMadeOf(raw.products), publish: raw.publish === true };
  return job === "123rf" ? { taken: num(raw.taken), asked, due: numOrNull(raw.due), settled: rf123MarkOf(raw.settled), leftover: leftoverOf(raw.leftover) } : { filled: num(raw.filled), asked };
}

function endOf(raw: unknown, job: AdobeJob): AdobeEnd | null {
  if (!isRecord(raw)) return null;
  const stuck = (Array.isArray(raw.stuck) ? raw.stuck : []).filter(isRecord)
    .map((s) => ({ id: text(s.id), name: text(s.name), reason: text(s.reason), ...(s.away === true ? { away: true } : {}), ...unsuccessfulOf(s.unsuccessful) }));
  return {
    ok: raw.ok === true, code: text(raw.code), reason: text(raw.reason).slice(0, 300), submitted: num(raw.submitted), shortened: num(raw.shortened),
    submits: num(raw.submits), tried: numOrNull(raw.tried), unsure: num(raw.unsure), stuck,
    trial: raw.trial === true, steps: Array.isArray(raw.steps) ? raw.steps.filter((s) => typeof s === "string") : null, inNew: numOrNull(raw.inNew),
    ...(job === "declined" ? { check: checkOf(raw) } : {}), ...(isCount(job) ? { counts: countsOf(raw) } : {}),
    ...ownOf(raw, job),
  };
}

async function ask(bridgeUrl: string, path: string, body?: unknown): Promise<{ status: number; body: Record<string, unknown> } | null> {
  try {
    const res = await fetch(`${helperBase(bridgeUrl)}/${path}`, body === undefined ? undefined
      : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const raw: unknown = await res.json().catch(() => null);
    return { status: res.status, body: isRecord(raw) ? raw : {} };
  } catch {
    return null;
  }
}

/** Sends everything in tab New to review. */
export const startAdobeRun = (bridgeUrl: string, want: AdobeWant): Promise<AdobeStart> => start(bridgeUrl, "adobe-web/start", want);
/** Fills in and submits what waits in Shutterstock's tab Not submitted. */
export const startShutterRun = (bridgeUrl: string, want: ShutterWant): Promise<AdobeStart> => start(bridgeUrl, "shutter-web/start", want);
/** Takes the files out of 123RF's FTP folder, waits for them in Draft and submits them. */
export const startRf123Run = (bridgeUrl: string, want: Rf123Want): Promise<AdobeStart> => start(bridgeUrl, "rf123-web/start", want);
/** Makes one product per icon or artboard on Creative Market; their files were handed over before (giveCreativeFile). */
export const startCreativeRun = (bridgeUrl: string, want: CreativeWant): Promise<AdobeStart> => start(bridgeUrl, "creative-web/start", want);
/** Reads why the newest `count` files of tab Not accepted were declined. */
export const startDeclinedCheck = (bridgeUrl: string, count: number): Promise<AdobeStart> => start(bridgeUrl, "adobe-web/declined", { count });

/** Reads how many files are in review and in tab New. */
export const startAdobeCounts = (bridgeUrl: string): Promise<AdobeStart> => start(bridgeUrl, "adobe-web/counts", {});
/** The same at Shutterstock: tabs Pending and Not submitted. */
export const startShutterCounts = (bridgeUrl: string, vision: boolean): Promise<AdobeStart> => start(bridgeUrl, "shutter-web/counts", { vision });
/** The same at 123RF: tabs Pending and Draft. */
export const startRf123Counts = (bridgeUrl: string): Promise<AdobeStart> => start(bridgeUrl, "rf123-web/counts", {});

/** Starts a run. One already working (another tab started it) is named, so it can be followed. */
async function start(bridgeUrl: string, path: string, want: unknown): Promise<AdobeStart> {
  const got = await ask(bridgeUrl, path, want);
  if (got === null) return { ok: false, reason: HELPER_DOWN, runId: null };
  if (got.status === 404) return { ok: false, reason: HELPER_OLD, runId: null };
  const runId = text(got.body.runId);
  if (got.status === 200 && runId !== "") return { ok: true, runId };
  return { ok: false, reason: text(got.body.reason) || `the local helper answered HTTP ${got.status}`, runId: runId || null };
}

export type GivenFile = { ok: true; file: string } | { ok: false; reason: string };

/** Hands one file of a product to the helper; the answer is the word the start names it by. */
export async function giveCreativeFile(bridgeUrl: string, name: string, bytes: Uint8Array, signal?: AbortSignal): Promise<GivenFile> {
  try {
    const res = await fetch(`${helperBase(bridgeUrl)}/creative-web/file?name=${encodeURIComponent(name)}`, {
      method: "POST", headers: { "content-type": "application/octet-stream" }, body: new Blob([bytes as BlobPart]), signal,
    });
    const raw: unknown = await res.json().catch(() => null), body = isRecord(raw) ? raw : {};
    if (res.ok && text(body.file) !== "") return { ok: true, file: text(body.file) };
    return { ok: false, reason: res.status === 404 ? HELPER_OLD : text(body.reason) || `the local helper answered HTTP ${res.status}` };
  } catch {
    return { ok: false, reason: signal?.aborted === true ? "cancelled" : HELPER_DOWN };
  }
}

/** The run by its name: null once the helper no longer knows it (it was restarted). */
export async function lookAtAdobeRun(bridgeUrl: string, runId: string, of: AdobeJob = "submit"): Promise<AdobeLook> {
  const got = await ask(bridgeUrl, `${BASES[of]}/progress?runId=${encodeURIComponent(runId)}`);
  if (got === null || got.status !== 200) return { ok: false, reason: got?.status === 404 ? HELPER_OLD : HELPER_DOWN };
  const run = got.body.run;
  if (!isRecord(run)) return { ok: true, run: null };
  const job: AdobeJob = JOBS.find((known) => known === run.job) ?? "submit";
  return { ok: true, run: { runId: text(run.runId), job, ended: run.state === "ended", live: liveOf(run.progress), end: endOf(run.result, job) } };
}

/** Brings the run's browser window to the front. */
export async function showAdobeWindow(bridgeUrl: string, job: AdobeJob = "submit"): Promise<void> {
  await ask(bridgeUrl, `${BASES[job]}/show`, {});
}

export async function cancelAdobeRun(bridgeUrl: string, runId: string, job: AdobeJob = "submit"): Promise<void> {
  await ask(bridgeUrl, `${BASES[job]}/cancel`, { runId });
}
