// dbattach.ts — the start: the app's state comes from the library database
// (2026-12-24, docs/current/sor/state-database.md). Runs before any store of the
// app is loaded (main.tsx).
//   database — it answered: what the browser still held was moved into it, what
//              could not be sent last time is on its way;
//   waiting  — this browser's state IS in a database, and that does not answer:
//              the app must not open on empty settings (it would save them);
//   browser  — never connected to a database: the browser's own storage, as before.
import { DEFAULT_HELPER_URL } from "../lib/helperurl";
import { isRecord } from "../lib/isrecord";
import { getState, putState, type StateAnswer, type StateGot, type StateItem } from "../lib/library/state";
import { JOINED_KEYS } from "../library/docmarks";
import { moveBrowserState } from "./dbmove";
import { connectDatabase, databaseUrl } from "./dbstate";
import { writeKey } from "./safestorage";
import { dropUnsent, UNSENT_PREFIX, unsentFor, type Unsent } from "./unsent";

/** All the browser keeps for good: where the database is — `{ v, url, path }`. */
export const ATTACHED_KEY = "iconSplitter.database.v1";
const HELPER_SETTING = "iconSplitter.upload.bridge.v1";

export type Attached = { state: "database"; path: string; moved: number } | { state: "waiting"; reason: string; path: string } | { state: "browser"; reason: string };
interface Address { url: string; path: string }

let joins: StateItem[] = [];
/** The upload records of this browser that differ from the database's: docsync.ts joins them once the stores are loaded. */
export const takePendingJoins = (): StateItem[] => { const now = joins; joins = []; return now; };

function read(key: string): Record<string, unknown> | null {
  try { const raw: unknown = JSON.parse(localStorage.getItem(key) ?? "null"); return isRecord(raw) ? raw : null; } catch { return null; }
}

function knownAddress(): Address | null {
  const raw = read(ATTACHED_KEY);
  return raw !== null && typeof raw.url === "string" && typeof raw.path === "string" ? { url: raw.url, path: raw.path } : null;
}

function keepAddress(address: Address): void {
  try { localStorage.setItem(ATTACHED_KEY, JSON.stringify({ v: 1, ...address })); } catch { /* a blocked browser asks at the usual address */ }
}

/** The helper's address was changed in the settings: the next start asks there first. */
export function rememberHelper(url: string): void {
  const known = knownAddress();
  if (known !== null) keepAddress({ ...known, url });
}

/** The address known, the one set by the user, the usual one: the first that answers. */
async function firstAnswer(known: Address | null, since = 0): Promise<{ url: string; got: StateAnswer<StateGot> }> {
  const set = read(HELPER_SETTING)?.url;
  const urls = [...new Set([known?.url, typeof set === "string" ? set : undefined, DEFAULT_HELPER_URL].filter((u): u is string => u !== undefined))];
  let last: { url: string; got: StateAnswer<StateGot> } | null = null;
  for (const url of urls) {
    const got = await getState(since, url);
    if (got.ok) return { url, got };
    if (last === null || last.got.ok || last.got.status === 0) last = { url, got }; // a reason beats silence
  }
  return last!;
}

/** Changes of a page that closed before they were saved. One that rests on a copy saved over since does not come back. */
function deliver(waiting: readonly Unsent[], docs: StateGot["docs"]): void {
  for (const { slot, at, items } of waiting) {
    for (const { key, text, base, sent } of items) {
      const now = docs[key];
      const newer = now !== undefined && now.rev > base && now.text !== sent && now.at > at;
      if (!newer) writeKey(key, text);
      else if (JOINED_KEYS.includes(key)) { localStorage.setItem(key, text); joins.push({ key, text }); } // kept until the join is saved
    }
    dropUnsent(slot);
  }
}

/** Does a helper with a database answer now? For an app that was opened before it was there. */
export const databaseAnswers = async (): Promise<boolean> => (await firstAnswer(knownAddress(), Number.MAX_SAFE_INTEGER)).got.ok;

const connect = (got: StateGot, url: string): void => {
  keepAddress({ url, path: got.path });
  connectDatabase(got, { put: (items, to) => putState(items, to, url), get: (since) => getState(since, url) }, url);
};

/** The helper was moved to another database: this window works with that one from now on. Null = done, else why not. */
export async function followDatabase(): Promise<string | null> {
  const url = databaseUrl(), got = await getState(0, url);
  if (!got.ok) return got.reason;
  connect(got.value, url);
  return null;
}

export async function attachDatabase(): Promise<Attached> {
  const known = knownAddress();
  const { url, got } = await firstAnswer(known);
  if (!got.ok) return known === null ? { state: "browser", reason: got.reason } : { state: "waiting", reason: got.reason, path: known.path };
  const waiting = unsentFor(got.value.path);
  const out = await moveBrowserState(got.value, url, (key) => key === ATTACHED_KEY || key.startsWith(UNSENT_PREFIX));
  if (!out.ok && known === null) return { state: "browser", reason: out.reason };
  joins = out.joins;
  connect(out.got, url);
  deliver(waiting, out.got.docs);
  return { state: "database", path: out.got.path, moved: out.moved };
}
