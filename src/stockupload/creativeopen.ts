// creativeopen.ts — products of Creative Market whose end nobody knows (2026-12-30): a run that works now, one the helper
// forgot (the computer went off), or one the shop gave no answer for. Such a product may be on sale already, so no factory
// and no ⏱ Auto upload makes it again by itself; the user looks there and sends it by hand, or gives the row its badge.

import { isRecord } from "../lib/isrecord";
import { CREATIVE_ID, type CreativeMade } from "../lib/stockupload/creativemarket";
import { readKey, writeKey } from "../state/safestorage";

export const CREATIVE_OPEN_KEY = "iconSplitter.stockUpload.creativeOpen.v1";
type How = "running" | "unknown";
type Entries = Array<[id: string, how: How]>;

/** Damaged = none (RULE 13). */
function read(): Entries {
  try {
    const raw: unknown = JSON.parse(readKey(CREATIVE_OPEN_KEY) ?? "null"), ids = isRecord(raw) && isRecord(raw.ids) ? raw.ids : {};
    return Object.entries(ids).filter((entry): entry is [string, How] => entry[1] === "running" || entry[1] === "unknown");
  } catch { return []; }
}
const write = (entries: Entries): void => { writeKey(CREATIVE_OPEN_KEY, JSON.stringify({ v: 1, ids: Object.fromEntries(entries) })); };

/** A run takes these up. One before it that never told its end stays not known. */
export function beginCreative(ids: readonly string[]): void {
  write([...read().map(([id]): [string, How] => [id, "unknown"]), ...ids.map((id): [string, How] => [id, "running"])]);
}

/** The run told its end: what it made, could not make, or never began is known; the rest stays. */
export function settleCreative(products: readonly CreativeMade[]): void {
  const state = new Map(products.map((p) => [p.id, p.state])), before = read();
  if (before.length === 0 && ![...state.values()].includes("unknown")) return;
  const lost = [...state].filter(([, how]) => how === "unknown").map(([id]): [string, How] => [id, "unknown"]);
  write([...before.filter(([id, how]) => how === "unknown" && !state.has(id)), ...lost]);
}

export const creativeOpen = (): ReadonlySet<string> => new Set(read().map(([id]) => id));

const NONE: ReadonlySet<string> = new Set();
/** The icons a factory of this stock does not draw. */
export const leftOutOf = (stockId: string): ReadonlySet<string> => (stockId === CREATIVE_ID ? creativeOpen() : NONE);
