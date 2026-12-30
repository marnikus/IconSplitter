// automodel.ts — ⏱ AUTO UPLOAD to Adobe Stock, Shutterstock (2026-12-24), 123RF (2026-12-26) and, without a review,
// Creative Market (2026-12-30, stock-upload-creative-auto.md; the others: docs/current/sor/stock-upload-auto.md; user: "check every x h the tab In review; below x files run
// the factory … after 1h check the tab New … submit all … then keep checking").
// What comes next, and when, after each look, upload and submit. Pure; the doing is
// in autodriver.ts. Every stock has its own settings and its own circle. Two rules keep it safe: nothing is uploaded on a number that was
// not read, and nothing more is uploaded before the last upload was submitted.

import { isRecord } from "../lib/isrecord";
import { MOST_ICONS } from "../lib/stockupload/creativeprices";
import { files } from "./adobewords";
import { isOpen, opensAt, parseTimes, type AutoTimes } from "./autotimes";
import { madeWords, outcomeWords } from "./creativeoutcome";
import type { FactoryEnd } from "./factoryrun";
import { ADOBE_SITE, CREATIVE_SITE, RF123_SITE, SHUTTER_SITE, upper, type RunSite } from "./runsites";

/** The stocks it works for, by their id in the app's list of stocks. */
export type AutoStockId = "adobe-stock" | "shutterstock" | "123rf" | "creative-market";
const AUTO_SITES: Readonly<Record<AutoStockId, RunSite>> = { "adobe-stock": ADOBE_SITE, shutterstock: SHUTTER_SITE, "123rf": RF123_SITE, "creative-market": CREATIVE_SITE };
export const AUTO_STOCKS = Object.keys(AUTO_SITES) as readonly AutoStockId[];
export const autoSiteOf = (stock: AutoStockId): RunSite => AUTO_SITES[stock];
/** It has no review: the only step is the upload, every X hours. */
export const isDirect = (stock: AutoStockId): boolean => autoSiteOf(stock).direct === true;

export interface AutoSettings {
  /** The only folder its icons and texts come from; "" = whichever is open. */
  folder: string;
  factoryId: string; /** Runs of the factory per upload. */ times: number; /** Upload when fewer files are in review. */ below: number; everyH: number; waitH: number;
  /** The fewest icons of a sheet it takes (Creative Market); 0 = the user did not say. */ minIcons: number;
  /** The only time it may upload; null = any time. */
  window: AutoTimes | null;
}
/** `uploading` is stored before the first file goes, so a page closed meanwhile never uploads twice. */
export type AutoStep = "check" | "upload" | "uploading" | "arrive" | "submit";
export interface AutoNote { at: number; text: string; err: boolean }
export interface AutoState {
  /** When it was turned on; 0 = off. It also names this turn: an answer for an earlier one is dropped. */
  since: number;
  step: AutoStep;
  nextAt: number;
  /** Files not submitted yet (Adobe: tab New) before the upload, and files uploaded. */
  before: number; sent: number;
  /** Looks for the uploaded files so far, and files not submitted yet at the last one. */
  looks: number; seen: number;
  /** Uploads and submits that failed in a row. */
  fails: number;
  last: AutoNote | null;
}
export interface AutoDoc { stock: AutoStockId; settings: AutoSettings; state: AutoState }
export type AutoCounts = { ok: true; inReview: number; inNew: number; blocked: string | null } | { ok: false; code: string; reason: string };
export interface AutoSubmitEnd { ok: boolean; code: string; reason: string; submitted: number; /** Files that stayed. */ left: number; /** Uploaded ones that never came to its tab. */ away?: number; /** And those it still works on: they come later. */ coming?: number; /** Marked for a second attempt. */ again?: number; /** Those it still works on since an earlier upload. */ older?: number }

const MIN = 60_000, HOUR = 60 * MIN;
const AGAIN_MS = 10 * MIN, GRACE_MS = MIN;
const MAX_LOOKS = 6, MAX_FAILS = 3;
/** 123RF works on some vectors for long (2026-12-30): the submit comes back for them, but not for ever. */
const LATER_MS = 30 * MIN, MAX_LATER = 4;
export const MAX_BELOW = 10_000, MAX_TIMES = 20;
const MIN_HOURS = 0.25, MAX_HOURS = 168;

export const DEFAULT_AUTO: AutoSettings = { folder: "", factoryId: "", times: 1, below: 50, everyH: 1, waitH: 1, minIcons: 0, window: null };
export const AUTO_OFF: AutoState = { since: 0, step: "check", nextAt: 0, before: 0, sent: 0, looks: 0, seen: 0, fails: 0, last: null };
/** 123RF's own robot waits for the files itself, so there it may start soon; a shop gets new products once a day. */
export function defaultsOf(stock: AutoStockId): AutoSettings {
  if (isDirect(stock)) return { ...DEFAULT_AUTO, everyH: 24 };
  return autoSiteOf(stock).takesIn === true ? { ...DEFAULT_AUTO, waitH: MIN_HOURS } : DEFAULT_AUTO;
}
/** What follows an upload: a look for the files, or the submit that takes them in. */
const afterFiles = (stock: AutoStockId): AutoStep => (autoSiteOf(stock).takesIn === true ? "submit" : "arrive");
const STEPS: readonly AutoStep[] = ["check", "upload", "uploading", "arrive", "submit"], DIRECT_STEPS: readonly AutoStep[] = ["upload", "uploading"];

const whole = (n: unknown, max: number): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= max;
const hours = (n: unknown): n is number => typeof n === "number" && n >= MIN_HOURS && n <= MAX_HOURS;

/** What the user typed; null = not usable. */
export function parseWhole(text: string, max: number): number | null {
  const n = text.trim() === "" ? Number.NaN : Number(text);
  return whole(n, max) ? n : null;
}
export function parseHours(text: string): number | null {
  const n = text.trim() === "" ? Number.NaN : Number(text.replace(",", "."));
  return hours(n) ? n : null;
}

function parseSettings(raw: unknown, base: AutoSettings): AutoSettings {
  if (!isRecord(raw)) return base;
  return {
    folder: typeof raw.folder === "string" ? raw.folder : "",
    factoryId: typeof raw.factoryId === "string" ? raw.factoryId : "",
    times: whole(raw.times, MAX_TIMES) ? raw.times : base.times, below: whole(raw.below, MAX_BELOW) ? raw.below : base.below,
    everyH: hours(raw.everyH) ? raw.everyH : base.everyH, waitH: hours(raw.waitH) ? raw.waitH : base.waitH,
    minIcons: whole(raw.minIcons, MOST_ICONS) ? raw.minIcons : base.minIcons, window: parseTimes(raw.window),
  };
}

function parseNote(raw: unknown): AutoNote | null {
  return isRecord(raw) && typeof raw.at === "number" && typeof raw.text === "string" ? { at: raw.at, text: raw.text.slice(0, 500), err: raw.err === true } : null;
}

const COUNTERS = ["since", "nextAt", "before", "sent", "looks", "fails"] as const;

/** A state that is not whole is "off": it must never send by accident. */
function parseState(raw: unknown, steps: readonly AutoStep[]): AutoState {
  if (!isRecord(raw) || !COUNTERS.every((k) => typeof raw[k] === "number" && Number.isFinite(raw[k]) && (raw[k] as number) >= 0)) return AUTO_OFF;
  const step = steps.find((s) => s === raw.step);
  if (step === undefined) return AUTO_OFF;
  const n = raw as Record<(typeof COUNTERS)[number], number>;
  return { since: n.since, step, nextAt: n.nextAt, before: n.before, sent: n.sent, looks: n.looks, seen: typeof raw.seen === "number" ? raw.seen : 0, fails: n.fails, last: parseNote(raw.last) };
}

export function parseAuto(stock: AutoStockId, stored: string | null): AutoDoc {
  let raw: unknown;
  try { raw = JSON.parse(stored ?? "null"); } catch { raw = null; }
  const base = defaultsOf(stock);
  return isRecord(raw) && raw.v === 1 ? { stock, settings: parseSettings(raw.settings, base), state: parseState(raw.state, isDirect(stock) ? DIRECT_STEPS : STEPS) } : { stock, settings: base, state: AUTO_OFF };
}

export const isOn = ({ state }: AutoDoc): boolean => state.since > 0;

/** Another folder is open (`open`, "" = none) than the one its icons come from: it waits, nothing is sent from there. */
export const folderAway = ({ settings }: AutoDoc, open: string): boolean => settings.folder !== "" && settings.folder !== open;

/** Outside its times it adds nothing, so it does not look for room either; what was uploaded is still submitted. */
export function outsideTimes({ state, settings }: AutoDoc, now: number): boolean {
  return (state.step === "check" || state.step === "upload") && settings.window !== null && !isOpen(settings.window, now);
}
/** When its next step comes. */
export function dueAt(doc: AutoDoc, now: number): number {
  const { state: { nextAt }, settings } = doc, then = Math.max(nextAt, now);
  return settings.window !== null && outsideTimes(doc, then) ? opensAt(settings.window, then) : nextAt;
}

const STALE_MS = HOUR;
/** The number in review was read before a long wait (its times ended, another stock was at work): it is read again first. */
export function lookAgain({ stock, state }: AutoDoc, now: number): AutoState | null {
  if (isDirect(stock) || state.last === null || now - state.last.at < STALE_MS) return null;
  return { ...state, step: "check", nextAt: now, last: { at: now, text: "Waited since the last look — looking again before it uploads", err: false } };
}

export const turnedOn = (now: number, stock?: AutoStockId): AutoState => ({ ...AUTO_OFF, since: now, nextAt: now, step: stock !== undefined && isDirect(stock) ? "upload" : "check" });
export const turnedOff = (now: number, text: string, err = false): AutoState => ({ ...AUTO_OFF, last: { at: now, text, err } });

const sameSettings = (a: AutoSettings, b: AutoSettings): boolean => (Object.keys(DEFAULT_AUTO) as Array<keyof AutoSettings>).every((key) => JSON.stringify(a[key]) === JSON.stringify(b[key]));

/** The wait that runs now, in hours; null = none that a setting names. A submit that failed waits for its next try. */
function waitOf({ stock, state: { step, sent, fails } }: AutoDoc, { everyH, waitH }: AutoSettings): number | null {
  if (step === "check" || (step === "upload" && isDirect(stock))) return everyH;
  return step === "arrive" || (step === afterFiles(stock) && sent > 0 && fails === 0) ? waitH : null;
}

/** Other settings while it is on: the running wait starts again with the new time. The same settings change nothing. */
export function withSettings(doc: AutoDoc, settings: AutoSettings, now: number): AutoDoc {
  const { state } = doc;
  if (!isOn(doc) || sameSettings(doc.settings, settings)) return { ...doc, settings };
  const wait = waitOf(doc, settings);
  return { ...doc, settings, state: wait === null ? state : { ...state, nextAt: now + wait * HOUR } };
}

/** After a reload: a minute before anything overdue is done, and an upload that was cut off is never repeated. */
export function resumed(doc: AutoDoc, now: number): AutoState {
  const { state, settings } = doc;
  if (state.since === 0) return state;
  if (state.step === "uploading" && isDirect(doc.stock)) {
    const last = { at: now, text: "The page was closed during the upload. What is not known to be there is not sent again: look at your products there", err: true };
    return { ...state, step: "upload", nextAt: now + settings.everyH * HOUR, last };
  }
  if (state.step === "uploading") {
    const last = { at: now, text: "The page was closed during the upload — what arrived will be submitted", err: true };
    return { ...state, step: afterFiles(doc.stock), nextAt: now + settings.waitH * HOUR, sent: 0, looks: 0, seen: 0, last };
  }
  return state.nextAt >= now + GRACE_MS ? state : { ...state, nextAt: now + GRACE_MS };
}

/** Nobody signed in, or answered the human check, in half an hour: not called for again before the next hour. */
const NOBODY: ReadonlySet<string> = new Set(["auth", "human"]);
const CANCELLED = "Turned off: you pressed Cancel";

/** The step did not work. The third time in a row it turns itself off: a refused sign-in is not tried all night. */
function failed({ state, settings }: AutoDoc, step: AutoStep, text: string, now: number): AutoState {
  const fails = state.fails + 1;
  if (fails >= MAX_FAILS) return turnedOff(now, `Turned off after ${MAX_FAILS} failures in a row. The last one: ${text}`, true);
  return { ...state, step, nextAt: now + settings.everyH * HOUR, fails, last: { at: now, text, err: true } };
}

/** The stock could not be read: look again soon. While files are awaited, this look counts as one that did not find them. */
function unread({ stock, state }: AutoDoc, reason: string, now: number): AutoState {
  const looks = state.step === "arrive" ? Math.min(state.looks + 1, MAX_LOOKS - 1) : 0;
  return { ...state, looks, nextAt: now + AGAIN_MS, last: { at: now, text: `Could not look at ${autoSiteOf(stock).name}: ${reason}`, err: true } };
}

type Counted = Extract<AutoCounts, { ok: true }>;

function afterReview({ stock, state, settings }: AutoDoc, got: Counted, now: number): AutoState {
  const later = (text: string, err = false): AutoState => ({ ...state, nextAt: now + settings.everyH * HOUR, last: { at: now, text, err } });
  const here = `${files(got.inReview)} in review`, { short } = autoSiteOf(stock);
  if (got.blocked === "payout") return later(`${short} wants your payout information first — nothing added`, true);
  if (got.blocked !== null) return later(`${here}. ${short} takes no more files now (its limit) — nothing added`);
  if (got.inReview >= settings.below) return { ...later(`${here} — enough, nothing added`), fails: 0 };
  return { ...state, step: "upload", nextAt: now, before: got.inNew, last: { at: now, text: `${here} — fewer than ${settings.below}, uploading`, err: false } };
}

/**
 * Have the uploaded files arrived? The stock needs time to take them in — but a few it
 * never takes hold nothing back: once no more come between two looks, the rest goes.
 */
function afterArrival(doc: AutoDoc, got: Counted, now: number): AutoState {
  const { state } = doc, looks = state.looks + 1, { tab } = autoSiteOf(doc.stock);
  const missing = state.before + state.sent - got.inNew;
  const none = got.inNew <= state.before, still = looks > 1 && got.inNew <= state.seen;
  if (missing > 0 && looks < MAX_LOOKS && (none || !still)) {
    const text = `${files(got.inNew)} in ${tab}, ${missing} still missing — looks again in 10 minutes`;
    return { ...state, looks, seen: got.inNew, nextAt: now + AGAIN_MS, last: { at: now, text, err: false } };
  }
  if (missing > 0 && none) return failed(doc, "check", `None of the ${files(state.sent)} uploaded is in ${tab}: not arrived, or already submitted by hand`, now);
  const why = doc.stock === "adobe-stock" ? " (Adobe’s page of failed uploads says why)" : "";
  const text = `${files(got.inNew)} in ${tab}${missing > 0 ? ` — ${missing} of the ${state.sent} uploaded files did not arrive${why}` : ""} — submitting`;
  return { ...state, step: "submit", nextAt: now, last: { at: now, text, err: missing > 0 } };
}

export function afterCounts(doc: AutoDoc, got: AutoCounts, now: number): AutoState {
  if (!got.ok && got.code === "cancelled") return turnedOff(now, CANCELLED);
  if (!got.ok && NOBODY.has(got.code)) return failed(doc, doc.state.step, `${autoSiteOf(doc.stock).short} waited for you: ${got.reason}`, now);
  if (!got.ok) return unread(doc, got.reason, now);
  return doc.state.step === "arrive" ? afterArrival(doc, got, now) : afterReview(doc, got, now);
}

/** A shop without a review: what was uploaded is there. The next products follow in X hours. */
function afterProducts(doc: AutoDoc, end: FactoryEnd, now: number): AutoState {
  const { creative } = end, made = creative === undefined ? "" : madeWords(creative);
  if (end.cancelled) return turnedOff(now, `${CANCELLED}. ${made === "" ? "Nothing was made" : made}`);
  if (creative === undefined) return failed(doc, "upload", `Nothing was uploaded: ${end.reason ?? "no reason given"}`, now);
  const told = outcomeWords(creative, end);
  if (told.failed) return failed(doc, "upload", told.text, now);
  return { ...doc.state, step: "upload", nextAt: now + doc.settings.everyH * HOUR, fails: 0, last: { at: now, text: told.text, err: told.err } };
}

export function afterUpload(doc: AutoDoc, end: FactoryEnd, now: number): AutoState {
  if (isDirect(doc.stock)) return afterProducts(doc, end, now);
  if (end.cancelled) return turnedOff(now, `${CANCELLED}. ${files(end.files)} had been uploaded`);
  if (end.files === 0) return failed(doc, "check", `Nothing was uploaded: ${end.reason ?? "no reason given"}`, now);
  const bad = end.failed > 0 ? ` · ${end.failed} could not be uploaded: ${end.reason ?? "no reason given"}` : "";
  return { ...doc.state, step: afterFiles(doc.stock), nextAt: now + doc.settings.waitH * HOUR, sent: end.files, looks: 0, seen: 0, last: { at: now, text: `${files(end.files)} uploaded${bad}`, err: end.failed > 0 } };
}

/** Of files left from an earlier upload only those are awaited that the submit came back for. */
const awaited = (looks: number, end: AutoSubmitEnd): AutoSubmitEnd => (looks > 0 ? { ...end, coming: (end.coming ?? 0) + (end.older ?? 0) } : end);

/** What was not sent: files that stayed in the tab, and uploaded ones the stock did not take in. */
function leftWords({ left, away = 0, coming = 0, again = 0 }: AutoSubmitEnd, { short, tab }: RunSite): string {
  const told: Array<[number, string]> = [[left, `${left} stayed in ${tab}`], [away, `${away} did not arrive in ${tab}`], [coming, `${short} still works on ${coming}`], [again, `↻ ${again} marked for a second attempt`]];
  return told.filter(([n]) => n > 0).map(([, words]) => ` · ${words}`).join("");
}

/** A run that went well and sent nothing, although there was something to send. */
function sentNothing({ stock, state }: AutoDoc, { submitted, left, coming = 0, again = 0 }: AutoSubmitEnd): string | null {
  const { tab, takesIn, short } = autoSiteOf(stock);
  if (submitted > 0 || coming > 0 || (again > 0 && state.looks > 0)) return null; // a later look: the others had gone before
  if (left > 0) return `No file in ${tab} could be submitted · ${left} stayed in ${tab}`;
  if (again > 0 && state.sent > 0) return `${short} took in none of the ${files(state.sent)} uploaded · ↻ ${again} marked for a second attempt`;
  return takesIn === true && state.sent > 0 ? `None of the ${files(state.sent)} uploaded came to ${tab}: not taken in, or already submitted by hand` : null;
}

/** Files the stock still works on: the submit comes back for them before anything is added; null = there are none, or it was often enough. */
function comesBack({ state }: AutoDoc, { coming = 0 }: AutoSubmitEnd, text: string, now: number): AutoState | null {
  if (coming === 0 || state.looks >= MAX_LATER) return null;
  return { ...state, step: "submit", nextAt: now + LATER_MS, sent: coming, looks: state.looks + 1, fails: 0, last: { at: now, text: `${text} — looks for them in 30 minutes`, err: false } };
}

export function afterSubmit(doc: AutoDoc, told: AutoSubmitEnd, now: number): AutoState {
  const { state, settings } = doc, end = awaited(state.looks, told), site = autoSiteOf(doc.stock), { short, tab } = site;
  if (end.code === "cancelled") return turnedOff(now, `${CANCELLED}. ${files(end.submitted)} had been sent to review`);
  const stayed = leftWords(end, site), nothing = sentNothing(doc, end);
  const later = { ...state, nextAt: now + settings.everyH * HOUR };
  if (!end.ok && end.code === "limit") return { ...later, last: { at: now, text: `${short}’s limit is reached: ${files(end.submitted)} sent to review${stayed} — tries again later`, err: false } };
  if (!end.ok) return failed({ ...doc, state: end.submitted > 0 ? { ...state, fails: 0, sent: 0 } : state }, "submit", `Not everything was submitted (${files(end.submitted)} sent): ${end.reason}`, now);
  if (nothing !== null) return failed(doc, "check", nothing, now);
  const text = end.submitted === 0 && stayed === "" ? `${upper(tab)} was empty — nothing to submit` : `${files(end.submitted)} sent to review${stayed}`;
  return comesBack(doc, end, text, now) ?? { ...later, step: "check", fails: 0, last: { at: now, text, err: stayed !== "" } };
}
