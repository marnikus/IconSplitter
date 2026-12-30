// approvalretry.ts — a ✓ Approve click whose save to the database was refused is not lost (2026-12-30,
// docs/current/sor/library-db-note.md; user: "it should never happened!!!!"). On 📁 Folders an approval is saved to the database
// by approvalsync.ts. When the helper is down or the database refuses, the click waits here: its row says so (svg/DbNoteLine.tsx),
// it is tried again every 30 s, and after the last try the row keeps the reason and a click on it saves the icon.
// Only the user's own click waits — nothing is ever taken from a folder by itself (user, 2026-12-30: "never reapprove anything
// from the folders anymore automatically"). Never against the database's own word: a newer decision on the icon ends the wait,
// and before every try the database is asked which icons it took out; one declined or removed after the click stays out.
import { useSyncExternalStore } from "react";
import { OLD_HELPER, savedIcons, takenOutIcons, type TakenOut } from "../lib/library/client";
import { log } from "../log/logstore";
import type { SvgReviewRec } from "../svg/reviewundo";
import { loadBridgeConfig } from "../upload/configstore";
import { onLibraryChanged } from "./news";

/** A try every `againMs`, `tries` times. */
export const approvalRetryTiming = { againMs: 30_000, tries: 10 };

export type ApprovalWait = { state: "retrying" | "failed"; reason: string };
/** Saves approved icons from their folder: which of them are saved, and why the others are not. */
export type SaveApproved = (recs: readonly SvgReviewRec[]) => Promise<{ saved: ReadonlySet<string>; failed: string | null }>;
interface Waiting { rec: SvgReviewRec; at: string; tries: number; save: SaveApproved }

const NOT_FOUND = "its approved SVG was not found in the folder";
const CHANGED = "the database changed meanwhile (another database, an import or a revert) — click to save it there";

const waiting = new Map<string, Waiting>();
let states: ReadonlyMap<string, ApprovalWait> = new Map();
let timer: ReturnType<typeof setTimeout> | null = null, busy = false;
const listeners = new Set<() => void>();

function set(changes: ReadonlyMap<string, ApprovalWait | null>): void {
  if (changes.size === 0) return;
  const next = new Map(states);
  for (const [id, s] of changes) if (s === null) next.delete(id); else next.set(id, s);
  states = next;
  for (const fn of [...listeners]) fn();
}

export const approvalWaitOf = (id: string): ApprovalWait | null => states.get(id) ?? null;
export const useApprovalWait = (id: string): ApprovalWait | null =>
  useSyncExternalStore((fn) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, () => approvalWaitOf(id), () => null);

/** The wait of these icons ends: a newer decision, or the database said something about them. */
function end(ids: Iterable<string>, state: (id: string) => ApprovalWait | null): void {
  const changes = new Map<string, ApprovalWait | null>();
  for (const id of ids) if (waiting.delete(id) || states.has(id)) changes.set(id, state(id));
  set(changes);
}

/** A newer decision on these icons: what waited for them is over. */
export const forgetApprovals = (ids: readonly string[]): void => end(ids, () => null);

onLibraryChanged((news) => {
  if (news === "all") { end([...waiting.keys()], () => ({ state: "failed", reason: CHANGED })); return; }
  end(news.saved, () => null); // saved after all: a click on the row
  end(news.removed.filter((id) => waiting.has(id)), () => ({ state: "failed", reason: "taken out of the database meanwhile — the database's decision stands" }));
});

/** Tests: nothing waits. */
export function resetApprovalRetry(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null; busy = false;
  waiting.clear();
  set(new Map([...states.keys()].map((id) => [id, null])));
}

function wake(): void {
  if (timer !== null || busy || waiting.size === 0) return;
  timer = setTimeout(() => { timer = null; void retryApprovalsNow(); }, approvalRetryTiming.againMs);
}

/** Approvals clicked at `at` that the database did not take: their rows say why, and they are tried again. */
export function waitForApprovals(recs: readonly SvgReviewRec[], reason: string | null, save: SaveApproved): void {
  if (recs.length === 0) return;
  const at = new Date().toISOString(), why = reason ?? NOT_FOUND;
  for (const rec of recs) waiting.set(rec.id, { rec, at, tries: 0, save });
  set(new Map(recs.map((rec) => [rec.id, { state: "retrying", reason: why }])));
  log({ level: "warn", feature: "library", action: "approval-waits", detail: `Database: ${recs.length} approved icon(s) not saved yet — tried again every ${approvalRetryTiming.againMs / 1000} s — ${why}` });
  wake();
}

const overruled = (w: Waiting, out: TakenOut | undefined): boolean => out !== undefined && Date.parse(out.at) > Date.parse(w.at);

/** One try for everything that waits now. */
export async function retryApprovalsNow(): Promise<void> {
  if (busy || waiting.size === 0) return;
  busy = true;
  try { await tryAgain(new Map(waiting)); } finally { busy = false; wake(); }
}

/**
 * Asks first what the database has and what it took out: an icon it has meanwhile (another window, an edit there) is never
 * written over by a folder's file; one it took out after the click stays out.
 */
async function tryAgain(taken: ReadonlyMap<string, Waiting>): Promise<void> {
  const ids = [...taken.keys()], base = loadBridgeConfig().url;
  const [out, has] = await Promise.all([takenOutIcons(ids, base), savedIcons(ids, base)]);
  const no = !out.ok ? out.reason : !has.ok ? has.reason : null;
  if (!out.ok || !has.ok) return settle(taken, { saved: new Set(), failed: no }, no === OLD_HELPER);
  const still = () => [...taken].filter(([id, w]) => waiting.get(id) === w); // a newer decision came meanwhile: not these
  end(still().filter(([id]) => has.value.has(id)).map(([id]) => id), () => null);
  end(still().filter(([id, w]) => overruled(w, out.value.get(id))).map(([id]) => id), (id) => ({ state: "failed", reason: whyOut(out.value.get(id)) }));
  for (const [save, group] of bySaver(still().map(([, w]) => w))) settle(new Map(group.map((w) => [w.rec.id, w])), await save(group.map((w) => w.rec)), false);
}

const whyOut = (t: TakenOut | undefined): string => `${t?.declined === true ? "declined" : "removed"} in the database after this approval (${t === undefined ? "" : new Date(t.at).toLocaleString()}) — the database's decision stands`;

function bySaver(list: readonly Waiting[]): Map<SaveApproved, Waiting[]> {
  const out = new Map<SaveApproved, Waiting[]>();
  for (const w of list) out.set(w.save, [...(out.get(w.save) ?? []), w]);
  return out;
}

/** What a try did: saved ones wait no more; the others try again, or after the last try (or `last`) keep the reason. */
function settle(taken: ReadonlyMap<string, Waiting>, out: { saved: ReadonlySet<string>; failed: string | null }, last: boolean): void {
  const changes = new Map<string, ApprovalWait | null>(), why = out.failed ?? NOT_FOUND;
  for (const [id, w] of taken) {
    if (waiting.get(id) !== w) continue; // a newer decision came meanwhile
    if (out.saved.has(id)) { waiting.delete(id); changes.set(id, null); continue; }
    w.tries += 1;
    const done = last || w.tries >= approvalRetryTiming.tries;
    if (done) waiting.delete(id);
    changes.set(id, { state: done ? "failed" : "retrying", reason: why });
  }
  set(changes);
  if (last || [...changes.values()].some((s) => s?.state === "failed")) log({ level: "warn", feature: "library", action: "approval-not-saved", detail: `The database did not take an approval, the row says why — ${why}` });
}
