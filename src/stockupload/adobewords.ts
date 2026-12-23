// adobewords.ts — the Adobe run in words and numbers for its bar: what it does
// now, what it waits for, and at the end what was sent, what stayed and why.
// Pure, so every sentence is testable.

import type { AdobeEnd, AdobeLive } from "../lib/stockupload/adobewebclient";
import type { BarStatus } from "../lib/processprogress";
import type { AdobeProcess } from "./adoberun";

const PHASES: Record<string, string> = {
  opening: "Opening the browser",
  "sign-in": "Waiting for your sign-in",
  loading: "Opening tab New",
  answers: "Select all · category · people or property: No · AI box",
  titles: "Looking at the red files",
  saving: "Saving on Adobe",
  submitting: "Pressing Submit",
  terms: "Adobe’s terms",
  human: "Waiting for your answer",
  confirming: "Selecting the files to submit",
  verifying: "Checking what Adobe took",
};

/** The two moments only the person can do; the small line of the bar is too short to say it. */
export const YOUR_TURN: Record<string, readonly [title: string, what: string]> = {
  "sign-in": ["Your turn: sign in at Adobe", "Sign in to Adobe Stock in the browser window that opened. The run goes on by itself."],
  human: ["Your turn: Adobe’s human check", "Adobe asks whether you are a human: answer it in the browser window. The app then selects the files and presses the last Submit by itself."],
};

export const files = (n: number): string => `${n} ${n === 1 ? "file" : "files"}`;

function runningDetail(live: AdobeLive | null): string {
  if (live === null) return PHASES.opening;
  const parts = [PHASES[live.phase] ?? "Working"];
  if (live.name !== "") parts.push(live.name);
  if (live.round > 0) parts.push(`round ${live.round} · ${files(live.onPage)} on this page`);
  if (live.shortened > 0) parts.push(`${live.shortened} titles shortened`);
  if (live.stuck > 0) parts.push(`${live.stuck} left out so far`);
  return parts.join(" · ");
}

function endTitle(end: AdobeEnd): string {
  const what = end.trial ? "Adobe Stock test" : "Adobe Stock";
  if (end.code === "cancelled") return `${what} · cancelled`;
  if (end.code === "limit") return `${what} · limit reached`;
  if (!end.ok) return `${what} · stopped`;
  if (end.trial) return end.tried === null ? `${what} · not finished` : `${what} · passed`;
  if (end.submitted === 0) return end.stuck.length === 0 ? "Adobe Stock · tab New is empty" : "Adobe Stock · no file could be submitted";
  return "Adobe Stock · submitted";
}

/** What went. A lost run knows only what it had seen before; it never claims a total. */
function sentWords(end: AdobeEnd): string {
  if (end.trial) return end.tried === null ? "nothing was sent" : `${files(end.tried)} ready, every step works, nothing was sent`;
  if (end.code !== "lost") return `${files(end.submitted)} submitted`;
  return end.submitted > 0 ? `at least ${files(end.submitted)} submitted` : "how many files went is not known";
}

export function endDetail(end: AdobeEnd): string {
  const parts: string[] = [];
  if (!end.ok && end.code !== "cancelled" && end.reason !== "") parts.push(end.reason);
  parts.push(sentWords(end));
  if (end.unsure > 0) parts.push(`${files(end.unsure)} were just handed over when it stopped — look in Adobe’s tab In review`);
  if (end.shortened > 0) parts.push(`${end.shortened} titles shortened`);
  const stayed = end.inNew ?? end.stuck.length;
  if (stayed > 0) parts.push(`${files(stayed)} in tab New`);
  return parts.join(" · ");
}

export function adobeStatusOf(p: AdobeProcess): BarStatus {
  if (p.end === null) return "running";
  if (p.end.code === "cancelled") return "cancelled";
  const nothing = p.end.submitted === 0 && p.end.tried === null && (p.end.trial || p.end.stuck.length > 0);
  if (!p.end.ok || nothing) return "failed";
  return p.end.submitted > 0 && p.end.stuck.length > 0 ? "warning" : "completed";
}

/** `say`: what must be read in full, in the wide part of the bar. */
export interface AdobeBar { title: string; detail: string; done: number; total: number; say: string | null }

/** The end: files submitted of the files tab New held; a trial counts what it had ready. */
function endBar(end: AdobeEnd, known: number): AdobeBar {
  const done = end.tried ?? end.submitted;
  const say = end.ok || end.code === "cancelled" || end.reason === "" ? null : `Stopped: ${end.reason}.`;
  return { title: endTitle(end), detail: endDetail(end), done, total: end.tried ?? Math.max(known, done + end.stuck.length), say };
}

export function adobeBarOf({ live, end, cancelling }: AdobeProcess): AdobeBar {
  const known = live?.total ?? 0;
  if (end !== null) return endBar(end, known);
  const done = live?.submitted ?? 0;
  const [title, say] = cancelling ? ["Adobe Stock · stopping…", null] : YOUR_TURN[live?.phase ?? ""] ?? ["Submitting to Adobe Stock", null];
  return { title, detail: runningDetail(live), done, total: Math.max(known, done), say };
}
