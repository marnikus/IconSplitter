// adobewords.ts — a run on a stock's website in words and numbers for its bar (whose
// words: runsites.ts): what it does now, what it waits for, and at the end what was sent, what stayed and why.
// Pure, so every sentence is testable.

import type { AdobeEnd, AdobeLive } from "../lib/stockupload/adobewebclient";
import type { BarStatus } from "../lib/processprogress";
import type { AdobeProcess } from "./adoberun";
import { ADOBE_SITE, siteOf, yourTurn, type RunSite } from "./runsites";

export const files = (n: number): string => `${n} ${n === 1 ? "file" : "files"}`;

/** What is counted while the run works, in the order it is told. */
const COUNTED = [["shortened", "titles shortened"], ["filled", "filled in"], ["taken", "taken in from FTP"], ["stuck", "left out so far"]] as const;

function runningDetail(live: AdobeLive | null, { phases }: RunSite): string {
  if (live === null) return phases.opening;
  const parts = [phases[live.phase] ?? "Working"];
  if (live.name !== "") parts.push(live.name);
  if (live.round > 0) parts.push(`round ${live.round} · ${files(live.onPage)} on this page`);
  const counted = COUNTED.filter(([key]) => (live[key] ?? 0) > 0).map(([key, words]) => `${live[key]} ${words}`);
  return [...parts, ...counted].join(" · ");
}

function endTitle(end: AdobeEnd, { name, tab }: RunSite): string {
  const what = end.trial ? `${name} test` : name;
  if (end.code === "cancelled") return `${what} · cancelled`;
  if (end.code === "limit") return `${what} · limit reached`;
  if (!end.ok) return `${what} · stopped`;
  if (end.trial) return end.tried === null ? `${what} · not finished` : `${what} · passed`;
  if (end.submitted === 0) return end.stuck.length === 0 ? `${name} · ${tab} is empty` : `${name} · no file could be submitted`;
  return `${name} · submitted`;
}

/** What went. A lost run knows only what it had seen before; it never claims a total. */
function sentWords(end: AdobeEnd): string {
  if (end.trial) return end.tried === null ? "nothing was sent" : `${files(end.tried)} ready, every step works, nothing was sent`;
  if (end.code !== "lost") return `${files(end.submitted)} submitted`;
  return end.submitted > 0 ? `at least ${files(end.submitted)} submitted` : "how many files went is not known";
}

/** What the robot had to do to the files, or to get them. */
function changedWords(end: AdobeEnd): string[] {
  const { shortened, filled = 0, taken = 0 } = end;
  return [...(taken > 0 ? [`${files(taken)} taken in from FTP`] : []), ...(shortened > 0 ? [`${shortened} titles shortened`] : []), ...(filled > 0 ? [`${files(filled)} filled in`] : [])];
}

export function endDetail(end: AdobeEnd, site: RunSite = ADOBE_SITE): string {
  const parts: string[] = [];
  if (!end.ok && end.code !== "cancelled" && end.reason !== "") parts.push(end.reason);
  parts.push(sentWords(end));
  if (end.unsure > 0) parts.push(`${files(end.unsure)} were just handed over when it stopped — look in ${site.short}’s ${site.review}`);
  parts.push(...changedWords(end));
  const stayed = end.inNew ?? end.stuck.length;
  if (stayed > 0) parts.push(`${files(stayed)} in ${site.tab}`);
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

/** The end: files submitted of the files the tab held; a trial counts what it had ready. */
function endBar(end: AdobeEnd, known: number, site: RunSite): AdobeBar {
  const done = end.tried ?? end.submitted;
  const say = end.ok || end.code === "cancelled" || end.reason === "" ? null : `Stopped: ${end.reason}.`;
  return { title: endTitle(end, site), detail: endDetail(end, site), done, total: end.tried ?? Math.max(known, done + end.stuck.length), say };
}

export function adobeBarOf({ job, live, end, cancelling }: AdobeProcess): AdobeBar {
  const known = live?.total ?? 0, site = siteOf(job);
  if (end !== null) return endBar(end, known, site);
  const done = live?.submitted ?? 0;
  const [title, say] = cancelling ? [`${site.name} · stopping…`, null] : yourTurn(site, live) ?? [`Submitting to ${site.name}`, null];
  return { title, detail: runningDetail(live, site), done, total: Math.max(known, done), say };
}
