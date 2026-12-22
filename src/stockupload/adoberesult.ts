// adoberesult.ts — the end of an Adobe run for its window (2026-12-22): how many
// files went to review, how many stayed in tab New and why, and after a test run
// (or a stop before anything went) every step with its state. Pure. It never
// guesses: what the helper could not see is "not known".

import type { AdobeEnd } from "../lib/stockupload/adobewebclient";
import { files } from "./adobewords";

export interface ResultNumber { key: "ready" | "sent" | "stayed"; label: string; value: string }
export interface ResultReason { reason: string; count: number; names: string[] }
export type StepState = "done" | "skipped" | "failed" | "open";
export interface ResultStep { step: string; text: string; state: StepState }
export interface AdobeResultView {
  good: boolean; title: string; numbers: ResultNumber[]; reasons: ResultReason[]; hint: string | null; steps: ResultStep[] | null;
  /** Files that went, or would go, without Adobe's AI box; null = none were marked. */
  byHand: { text: string; names: string[] } | null;
}

/** Ends that are nobody's fault: no step is marked as failed for them. */
const NO_FAULT = new Set(["limit", "payout", "cancelled", "lost"]);
const NOT_KNOWN = "not known";

/** Every step in order; `skip` = what it means when Adobe did not need it; `only` = the kind of run that has it. */
const STEPS: ReadonlyArray<{ step: string; text: string; skip?: string; only?: "real" }> = [
  { step: "signed-in", text: "Signed in to Adobe Stock" },
  { step: "opened", text: "Tab New opened" },
  { step: "answers", text: "All files selected, category, people or property: No, AI answer" },
  { step: "titles", text: "Red files checked, too long titles shortened", skip: "no file needed it" },
  { step: "saved", text: "Answers saved on Adobe" },
  { step: "submit", text: "Submit pressed, Adobe’s pop-up opened" },
  { step: "terms", text: "First pop-up: both boxes ticked, Continue", skip: "Adobe did not ask" },
  { step: "human", text: "Human check answered by you", skip: "Adobe did not ask" },
  { step: "chosen", text: "Last pop-up: files selected" },
  { step: "last-ready", text: "Last Submit button works" },
  { step: "last-sent", text: "Last Submit pressed", only: "real" },
  { step: "counted", text: "Files gone from tab New", only: "real" },
];

/** The step a stop belongs to: the first one without a proof. A step only Adobe can ask for counts just when it did. */
function stopsAt(end: AdobeEnd, steps: typeof STEPS, last: number): string | null {
  if (end.ok || NO_FAULT.has(end.code)) return null;
  if (end.code === "human") return "human";
  return steps.slice(last + 1).find((s) => s.step !== "human" && s.step !== "titles")?.step ?? null;
}

function stepsOf(end: AdobeEnd): ResultStep[] | null {
  const done = end.steps;
  if (done === null || !(end.trial || (!end.ok && end.submits === 0 && !NO_FAULT.has(end.code)))) return null;
  const steps = STEPS.filter((s) => s.only === undefined || !end.trial);
  const last = steps.reduce((at, s, i) => (done.includes(s.step) ? i : at), -1);
  const failed = stopsAt(end, steps, last);
  return steps.map(({ step, text, skip }, i) => {
    if (done.includes(step)) return { step, state: "done", text: step === "last-ready" && end.trial ? `${text}: it was not pressed, this was a test` : text };
    if (step === failed) return { step, state: "failed", text };
    return i < last ? { step, state: "skipped", text: `${text} — ${skip ?? "not needed"}` } : { step, state: "open", text };
  });
}

/** Files in New that have no problem of their own: the run did not get to them, or Adobe took no more. */
function restOf(end: AdobeEnd): ResultReason | null {
  const count = (end.inNew ?? 0) - end.stuck.length - (end.trial ? end.tried ?? 0 : 0);
  if (count <= 0) return null;
  if (end.code === "cancelled") return { count, reason: "you cancelled before the robot got to them", names: [] };
  if (!end.ok) return { count, reason: end.reason, names: [] };
  return { count, reason: end.trial ? "not tested: a test run checks one page (100 files) only" : "the robot did not get to them — start it again", names: [] };
}

function reasonsOf(end: AdobeEnd): ResultReason[] {
  const groups = new Map<string, ResultReason>();
  for (const file of end.stuck) {
    const group = groups.get(file.reason) ?? { reason: file.reason, count: 0, names: [] };
    groups.set(file.reason, { ...group, count: group.count + 1, names: file.name === "" ? group.names : [...group.names, file.name] });
  }
  const rest = restOf(end);
  if (rest === null) return [...groups.values()];
  return end.ok ? [...groups.values(), rest] : [rest, ...groups.values()];
}

function sentOf(end: AdobeEnd): string {
  if (end.code === "lost" && end.submitted === 0) return NOT_KNOWN;
  return end.code === "lost" || end.unsure > 0 ? `at least ${end.submitted}` : String(end.submitted);
}

function numbersOf(end: AdobeEnd): ResultNumber[] {
  const sent: ResultNumber = { key: "sent", label: "sent to review", value: sentOf(end) };
  const stayed: ResultNumber = { key: "stayed", label: end.trial ? "in tab New" : "stayed in tab New, not sent", value: end.inNew === null ? NOT_KNOWN : String(end.inNew) };
  return end.trial ? [{ key: "ready", label: "ready to submit", value: String(end.tried ?? 0) }, sent, stayed] : [sent, stayed];
}

function testTitle(end: AdobeEnd): string {
  if (end.ok && end.tried !== null) return "Test passed: every step works";
  if (end.ok) return end.inNew === 0 ? "Test not finished: tab New is empty" : "Test not finished: no file was ready to submit";
  if (end.code === "cancelled") return "Test cancelled";
  return NO_FAULT.has(end.code) ? "Test stopped: Adobe takes no files now" : "Test failed at one step";
}

const were = (n: number): string => `${files(n)} ${n === 1 ? "was" : "were"} sent`;

function realTitle(end: AdobeEnd): string {
  const stayed = end.inNew !== null && end.inNew > 0 ? `, ${end.inNew} stayed` : "";
  const stops: Record<string, string> = {
    limit: `Adobe’s limit is reached: ${were(end.submitted)}${stayed}`, payout: "Adobe wants your payout information first",
    cancelled: `Cancelled: ${were(end.submitted)}${stayed}`, lost: "The result is not known",
  };
  if (!end.ok) return stops[end.code] ?? "Stopped by an error the robot could not solve";
  if (end.submitted > 0) return `${were(end.submitted)} to review${stayed}`;
  return end.stuck.length === 0 && !end.inNew ? "Tab New is empty: there was nothing to send" : "No file could be sent";
}

function hintOf(end: AdobeEnd): string | null {
  const parts: string[] = [];
  if (!end.ok && end.code !== "cancelled" && restOf(end) === null && end.reason !== "") parts.push(`${end.reason}.`);
  if (end.unsure > 0) parts.push(`${files(end.unsure)} were handed over right before the stop: look in Adobe’s tab In review whether they arrived.`);
  if (end.shortened > 0) parts.push(`${end.shortened === 1 ? "1 title was" : `${end.shortened} titles were`} shortened to 200 characters.`);
  return parts.length > 0 ? parts.join(" ") : null;
}

function byHandOf(end: AdobeEnd): AdobeResultView["byHand"] {
  if (end.byHand === null) return null;
  const names = end.byHand.map((file) => file.name);
  if (names.length === 0) return { names, text: "None of the files it looked at is marked as made by hand: Adobe’s AI box is on for all of them" };
  return { names, text: `${files(names.length)} made by hand: Adobe’s AI box is off for ${names.length === 1 ? "it" : "them"}, on for all others` };
}

export function resultOf(end: AdobeEnd): AdobeResultView {
  const reasons = reasonsOf(end);
  const good = end.ok && (end.trial ? end.tried !== null : reasons.length === 0 && end.unsure === 0);
  return { good, title: end.trial ? testTitle(end) : realTitle(end), numbers: numbersOf(end), reasons, hint: hintOf(end), steps: stepsOf(end), byHand: byHandOf(end) };
}
