// creativewords.ts — a Creative Market run in words, for its bar, the upload's bar and the
// window at its end (StockCreativeResult.tsx). Pure.

import type { AdobeEnd, AdobeLive } from "../lib/stockupload/adobewebclient";
import { isMade, type CreativeMade } from "../lib/stockupload/creativemarket";
import type { AdobeProcess } from "./adoberun";
import type { AdobeBar } from "./adobewords";
import { CREATIVE_SITE, upper, yourTurn } from "./runsites";

export const products = (n: number): string => `${n} ${n === 1 ? "product" : "products"}`;
const count = (end: AdobeEnd, state: CreativeMade["state"]): number => (end.products ?? []).filter((p) => p.state === state).length;

/** "product 2 of 5 · Adding the tags · Healthy food icons". */
function workOf(live: AdobeLive | null): string {
  if (live === null) return CREATIVE_SITE.phases.opening;
  const where = live.round > 0 ? `product ${live.round} of ${live.total ?? live.round}` : "";
  return [where, CREATIVE_SITE.phases[live.phase] ?? "Working", live.name].filter((words) => words !== "").join(" · ");
}

/** What the robot does now, with the shop's name in front; or what the person must do. */
export function creativeNow({ live, cancelling }: AdobeProcess): string {
  if (cancelling) return `${CREATIVE_SITE.name} · stopping…`;
  const turn = yourTurn(CREATIVE_SITE, live);
  return turn === null ? `${CREATIVE_SITE.name} · ${workOf(live)}` : `${turn[0]}. ${turn[1]}`;
}

/** What is there now, by kind. */
export function creativeCounts(end: AdobeEnd): string {
  const drafts = count(end, "draft"), published = count(end, "published"), failed = count(end, "failed") + count(end, "unknown");
  const parts = [...(published > 0 ? [`${products(published)} published`] : []), ...(drafts > 0 ? [`${products(drafts)} saved as draft`] : []), ...(failed > 0 ? [`${products(failed)} not made`] : [])];
  return parts.length === 0 ? "no product was made" : parts.join(", ");
}

/** Why it stopped by itself; null = it did not. */
const stopOf = ({ ok, code, reason }: AdobeEnd): string | null => (ok || code === "cancelled" || reason === "" ? null : reason);

export function creativeDetail(end: AdobeEnd): string {
  const stop = stopOf(end);
  return stop === null ? creativeCounts(end) : `${creativeCounts(end)} · ${stop}`;
}

export interface CreativeResultView { good: boolean; title: string; hint: string | null; rows: CreativeMade[] }

/** Every product ended as the user wished it. */
function allAsWished({ ok, publish, products: rows = [] }: AdobeEnd): boolean {
  const wished = (p: CreativeMade) => (publish === true ? p.state === "published" : isMade(p));
  return ok && rows.length > 0 && rows.every(wished);
}

function hintOf(end: AdobeEnd): string | null {
  const stop = stopOf(end), parts = stop === null ? [] : [`It stopped: ${stop}.`];
  if (count(end, "draft") > 0) parts.push("Drafts are not on sale yet: open each one, look at it, and press Publish.");
  for (const said of end.asked ?? []) parts.push(`Creative Market asked: “${said}”.`);
  return parts.length === 0 ? null : parts.join(" ");
}

export function creativeResultOf(end: AdobeEnd): CreativeResultView {
  const counted = creativeCounts(end);
  return { good: allAsWished(end), title: end.code === "cancelled" ? `Cancelled: ${counted}` : upper(counted), hint: hintOf(end), rows: end.products ?? [] };
}

function endBar(end: AdobeEnd, known: number): AdobeBar {
  const stop = stopOf(end), how = end.code === "cancelled" ? "cancelled" : end.ok ? "finished" : "stopped";
  return {
    title: `${CREATIVE_SITE.name} · ${how}`, detail: creativeDetail(end), say: stop === null ? null : `Stopped: ${stop}.`,
    done: end.submitted, total: Math.max(known, end.products?.length ?? 0, end.submitted),
  };
}

export function creativeBarOf(p: AdobeProcess): AdobeBar {
  const known = p.live?.total ?? 0, done = p.live?.submitted ?? 0;
  if (p.end !== null) return endBar(p.end, known);
  const [title, say] = (p.cancelling ? null : yourTurn(CREATIVE_SITE, p.live)) ?? [`Making products on ${CREATIVE_SITE.name}`, null];
  return { title, detail: creativeNow(p), done, total: Math.max(known, done), say };
}
