// library/state.ts — the app's saved state in the library database: the app's
// side of tools/bridge/library/state.mjs (2026-12-24, docs/current/sor/state-database.md).
// Nothing here throws. `status` 0 = nobody answered.
import { HELPER_FIX_HINT, helperBase } from "../helperurl";
import { isRecord } from "../isrecord";

/** One store's text ("" = it was removed), its number and when it was saved. */
export interface StateDoc { text: string; rev: number; at: string }
export type StateDocs = Record<string, StateDoc>;
/** `base`: the number of the copy this text was made from. */
export interface StateItem { key: string; text: string; base?: number }
export interface StateGot { path: string; rev: number; docs: StateDocs }
export interface StatePut { path: string; before: number; rev: number; saved: Record<string, number>; conflicts: StateDocs }
export type StateAnswer<T> = { ok: true; value: T } | { ok: false; reason: string; status: number };

/** Long enough for a slow disk, short enough not to hold the start for ever. */
const WAIT_MS = 20_000;
const DOWN = `the helper is not running — ${HELPER_FIX_HINT}`;
const OLD = "the helper is of an older version — it takes the new one by itself in a minute, or restart run_ftp_bridge.bat";

const LEASE = "/library/state/lease";
/** The lease is given back by a page that closes: that request may outlive it. */
async function ask<T>(url: string, route: string, body: unknown): Promise<StateAnswer<T>> {
  try {
    const res = await fetch(`${helperBase(url)}${route}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(WAIT_MS), keepalive: route === LEASE });
    const out: unknown = await res.json().catch(() => null);
    if (res.ok && isRecord(out)) return { ok: true, value: out as T };
    const reason = isRecord(out) && typeof out.reason === "string" ? out.reason : `the helper answered HTTP ${res.status}`;
    return { ok: false, status: res.status, reason: res.status === 404 ? OLD : reason };
  } catch {
    return { ok: false, status: 0, reason: DOWN };
  }
}

export const getState = (since: number, url: string) => ask<StateGot>(url, "/library/state/get", { since });
export const putState = (items: readonly StateItem[], path: string, url: string) => ask<StatePut>(url, "/library/state/put", { items, path });
export const keepAside = (note: string, items: readonly StateItem[], url: string) => ask<{ kept: number }>(url, "/library/state/aside", { note, items });
export const askLease = (o: { name: string; id: string; release?: true }, url: string) => ask<{ mine: boolean }>(url, LEASE, o);
