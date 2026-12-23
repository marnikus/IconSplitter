// declinedwords.ts — the check of Adobe's tab "Not accepted" in words: its bar
// while it works, and its end. Pure, like adobewords.ts for the submit run.

import type { AdobeEnd, AdobeLive, DeclinedCheck } from "../lib/stockupload/adobewebclient";
import type { AdobeProcess } from "./adoberun";
import type { AdobeBar } from "./adobewords";
import { ADOBE_SITE } from "./runsites";

const PHASES: Record<string, string> = {
  opening: "Opening the browser", "sign-in": "Waiting for your sign-in", loading: "Opening tab Not accepted", reasons: "Reading why each image was not accepted",
};

export const images = (n: number): string => `${n} ${n === 1 ? "image" : "images"}`;

const dayOf = (iso: string): string => new Date(iso).toLocaleDateString();

/** "3 images checked of 340 in Adobe’s tab Not accepted, uploaded 12/1/2026 – 12/20/2026". */
export function checkedWords({ checked, total, files }: DeclinedCheck): string {
  if (total === 0) return "Adobe’s tab Not accepted is empty";
  const days = files.map((f) => f.date).filter((d): d is string => d !== null).sort();
  const range = days.length === 0 ? "" : `, uploaded ${dayOf(days[0])} – ${dayOf(days[days.length - 1])}`;
  return `${images(checked)} checked${total === null ? "" : ` of ${total}`} in Adobe’s tab Not accepted${range}`;
}

export function declinedEndTitle(end: AdobeEnd): string {
  if (end.ok) return "Declined images checked";
  return end.code === "cancelled" ? "Cancelled — the check is not complete" : "Stopped — the check is not complete";
}

export function declinedDetail({ end, matched }: Pick<AdobeProcess, "end" | "matched">): string {
  if (end?.check === undefined) return end?.reason ?? "";
  const parts = [checkedWords(end.check)];
  if (matched !== null) parts.push(`${matched.found} marked in Upload history`);
  if (matched !== null && matched.missing.length > 0) parts.push(`${matched.missing.length} not found there`);
  if (end.check.unread > 0) parts.push(`${end.check.unread} without an answer`);
  return parts.join(" · ");
}

function endedBar(p: AdobeProcess, end: AdobeEnd): AdobeBar {
  const done = end.check?.checked ?? 0;
  const say = end.ok || end.code === "cancelled" || end.reason === "" ? null : `Stopped: ${end.reason}.`;
  return { title: declinedEndTitle(end), detail: declinedDetail(p), done, total: Math.max(p.live?.total ?? 0, done), say };
}

/** `live` is null until the helper has said something. */
function workingBar(live: AdobeLive | null, cancelling: boolean): AdobeBar {
  const { phase, checked: done, total } = { phase: "opening", checked: 0, ...live, total: live?.total ?? 0 };
  const [title, say] = cancelling ? ["Adobe Stock · stopping…", null] : ADOBE_SITE.turn[phase] ?? ["Checking declined images", null];
  return { title, detail: `${PHASES[phase] ?? "Working"}${total > 0 ? ` · ${done} of ${total}` : ""}`, done, total: Math.max(total, done), say };
}

export const declinedBarOf = (p: AdobeProcess): AdobeBar => (p.end === null ? workingBar(p.live, p.cancelling) : endedBar(p, p.end));
