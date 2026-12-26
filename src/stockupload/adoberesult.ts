// adoberesult.ts — the end of a run on a stock's website for its window (2026-12-22;
// the stock's own words: runsites.ts): how many files went to review, how many stayed and why, and after a test run
// (or a stop before anything went) every step with its state. Pure. It never
// guesses: what the helper could not see is "not known".

import type { AdobeEnd } from "../lib/stockupload/adobewebclient";
import { files } from "./adobewords";
import { ADOBE_SITE, upper, type RunSite, type SiteStep } from "./runsites";

export interface ResultNumber { key: "due" | "taken" | "ready" | "sent" | "stayed"; label: string; value: string }
export interface ResultReason { reason: string; count: number; names: string[] }
export type StepState = "done" | "skipped" | "failed" | "open";
export interface ResultStep { step: string; text: string; state: StepState }
export interface AdobeResultView {
  good: boolean; title: string; numbers: ResultNumber[]; reasons: ResultReason[]; hint: string | null; steps: ResultStep[] | null;
}

/** Ends that are nobody's fault: no step is marked as failed for them. */
const NO_FAULT = new Set(["limit", "payout", "cancelled", "lost"]);
const NOT_KNOWN = "not known";

/** The step a stop belongs to: the first one without a proof. A step only the stock can ask for counts just when it did. */
function stopsAt(end: AdobeEnd, steps: readonly SiteStep[], last: number): string | null {
  if (end.ok || NO_FAULT.has(end.code)) return null;
  if (end.code === "human") return "human";
  return steps.slice(last + 1).find((s) => s.step !== "human" && s.step !== "titles")?.step ?? null;
}

function stepsOf(end: AdobeEnd, site: RunSite): ResultStep[] | null {
  const done = end.steps;
  if (done === null || !(end.trial || (!end.ok && end.submits === 0 && !NO_FAULT.has(end.code)))) return null;
  const steps = site.steps.filter((s) => s.only === undefined || !end.trial || done.includes(s.step) || s.step === end.code);
  const last = steps.reduce((at, s, i) => (done.includes(s.step) ? i : at), -1);
  const failed = stopsAt(end, steps, last);
  return steps.map(({ step, text, skip }, i) => {
    if (done.includes(step)) return { step, state: "done", text: step === "last-ready" && end.trial ? `${text}: it was not pressed, this was a test` : text };
    if (step === failed) return { step, state: "failed", text };
    return i < last ? { step, state: "skipped", text: `${text} — ${skip ?? "not needed"}` } : { step, state: "open", text };
  });
}

/** Files in the tab that have no problem of their own: the run did not get to them, or the stock took no more. */
function restOf(end: AdobeEnd, site: RunSite): ResultReason | null {
  const count = (end.inNew ?? 0) - end.stuck.filter((file) => file.away !== true).length - (end.trial ? end.tried ?? 0 : 0);
  if (count <= 0) return null;
  if (end.code === "cancelled") return { count, reason: "you cancelled before the robot got to them", names: [] };
  if (!end.ok) return { count, reason: end.reason, names: [] };
  return { count, reason: end.trial ? `not tested: a test run checks ${site.onePage} only` : "the robot did not get to them — start it again", names: [] };
}

function reasonsOf(end: AdobeEnd, site: RunSite): ResultReason[] {
  const groups = new Map<string, ResultReason>();
  for (const file of end.stuck) {
    const group = groups.get(file.reason) ?? { reason: file.reason, count: 0, names: [] };
    groups.set(file.reason, { ...group, count: group.count + 1, names: file.name === "" ? group.names : [...group.names, file.name] });
  }
  const rest = restOf(end, site);
  if (rest === null) return [...groups.values()];
  return end.ok ? [...groups.values(), rest] : [rest, ...groups.values()];
}

function sentOf(end: AdobeEnd): string {
  if (end.code === "lost" && end.submitted === 0) return NOT_KNOWN;
  return end.code === "lost" || end.unsure > 0 ? `at least ${end.submitted}` : String(end.submitted);
}

function numbersOf(end: AdobeEnd, { tab }: RunSite): ResultNumber[] {
  const sent: ResultNumber = { key: "sent", label: "sent to review", value: sentOf(end) };
  const stayed: ResultNumber = { key: "stayed", label: end.trial ? `in ${tab}` : `stayed in ${tab}, not sent`, value: end.inNew === null ? NOT_KNOWN : String(end.inNew) };
  const due: ResultNumber[] = end.due ? [{ key: "due", label: "uploaded from here since the last submit", value: String(end.due) }] : [];
  const noFtp = end.ok && end.steps?.includes("vectors") === false; // everything was in Draft already
  const taken: ResultNumber[] = end.taken === undefined || noFtp ? due : [...due, { key: "taken", label: "taken in from FTP", value: String(end.taken) }];
  return end.trial ? [...taken, { key: "ready", label: "ready to submit", value: String(end.tried ?? 0) }, sent, stayed] : [...taken, sent, stayed];
}

function testTitle(end: AdobeEnd, { tab, short }: RunSite): string {
  if (end.ok && end.tried !== null) return "Test passed: every step works";
  if (end.ok) return end.inNew === 0 ? `Test not finished: ${tab} is empty` : "Test not finished: no file was ready to submit";
  if (end.code === "cancelled") return "Test cancelled";
  return NO_FAULT.has(end.code) ? `Test stopped: ${short} takes no files now` : "Test failed at one step";
}

const were = (n: number): string => `${files(n)} ${n === 1 ? "was" : "were"} sent`;

function realTitle(end: AdobeEnd, { tab, short }: RunSite): string {
  const stayed = end.inNew !== null && end.inNew > 0 ? `, ${end.inNew} stayed` : "";
  const stops: Record<string, string> = {
    limit: `${short}’s limit is reached: ${were(end.submitted)}${stayed}`, payout: `${short} wants your payout information first`,
    cancelled: `Cancelled: ${were(end.submitted)}${stayed}`, lost: "The result is not known",
  };
  if (!end.ok) return stops[end.code] ?? "Stopped by an error the robot could not solve";
  if (end.submitted > 0) return `${were(end.submitted)} to review${stayed}`;
  return end.stuck.length === 0 && !end.inNew ? `${upper(tab)} is empty: there was nothing to send` : "No file could be sent";
}

/** What a pop-up said that the person had to answer: the next version of the robot can learn it. */
const askedWords = (end: AdobeEnd, site: RunSite): string[] => (end.asked ?? []).map((words) => `${site.short} asked: “${words}”.`);

/** The numbers agree (user, 2026-12-26: "if number of sended files same as submitted than it was success"). */
const allWentWords = (end: AdobeEnd): string[] =>
  (end.ok && end.due && end.submitted >= end.due && end.stuck.length === 0 && !end.inNew ? [`All ${files(end.due)} uploaded from here are submitted.`] : []);

function hintOf(end: AdobeEnd, site: RunSite): string | null {
  const parts: string[] = [];
  if (!end.ok && end.code !== "cancelled" && restOf(end, site) === null && end.reason !== "") parts.push(`${end.reason}.`);
  if (end.unsure > 0) parts.push(`${files(end.unsure)} were handed over right before the stop: look in ${site.short}’s ${site.review} whether they arrived.`);
  if (end.shortened > 0) parts.push(`${end.shortened === 1 ? "1 title was" : `${end.shortened} titles were`} shortened to 200 characters.`);
  parts.push(...allWentWords(end), ...askedWords(end, site));
  return parts.length > 0 ? parts.join(" ") : null;
}

export function resultOf(end: AdobeEnd, site: RunSite = ADOBE_SITE): AdobeResultView {
  const reasons = reasonsOf(end, site);
  const good = end.ok && (end.trial ? end.tried !== null : reasons.length === 0 && end.unsure === 0);
  return { good, title: end.trial ? testTitle(end, site) : realTitle(end, site), numbers: numbersOf(end, site), reasons, hint: hintOf(end, site), steps: stepsOf(end, site) };
}
