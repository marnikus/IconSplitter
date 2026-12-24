// dbmove.ts — what a browser still holds goes into the library database, once
// (2026-12-24, docs/current/sor/state-database.md). Rules:
//   * nothing leaves the browser before it was READ BACK from the database;
//   * a store the database does not have yet: the browser's copy moves;
//   * a store both have differently: the database's is the one in use — it was
//     moved there from the browser the user works in. The upload records are
//     joined instead (docsync.ts); of anything else this browser's older copy is
//     kept aside in the database, never silently thrown away;
//   * the builder's lists: the full browser had refused them and kept the newer
//     ones in its own database (IndexedDB) — the newer ones move.
import { idbDelete, idbGet, LISTS_STORE } from "../batch/store";
import { isRecord } from "../lib/isrecord";
import { getState, keepAside, putState, type StateDocs, type StateGot, type StateItem } from "../lib/library/state";
import { DOC_SYNC_KEY, JOINED_KEYS, markKey, markOf, parseMarks } from "../library/docmarks";

const OURS = /^(iconSplitter\.[A-Za-z0-9._-]{1,120}|batch-prefs-v1)$/;
const STAMPS_KEY = "iconSplitter.svgBuilder.listStamps.v1";
/** Bookkeeping between the browser and a database: of no use once there is only one copy. */
const DROPPED = new Set([DOC_SYNC_KEY, STAMPS_KEY]);
const LISTS = { templates: "iconSplitter.svgBuilder.templates.v1", artboards: "iconSplitter.svgBuilder.artboards.v1" } as const;

export interface MoveResult { ok: boolean; reason: string; moved: number; got: StateGot; joins: StateItem[] }

/** `skip`: the browser's own records about the database (its address, changes on their way). */
function browserTexts(skip: (key: string) => boolean): Map<string, string> {
  const out = new Map<string, string>();
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i) ?? "";
    if (OURS.test(key) && !skip(key)) out.set(key, localStorage.getItem(key) ?? "");
  }
  return out;
}

/** The builder's lists where the browser's own database has a later save than localStorage took; answers what to clear there. */
async function takeNewerLists(texts: Map<string, string>): Promise<string[]> {
  const stamps = parseMarks(texts.get(STAMPS_KEY) ?? null) as Record<string, unknown>;
  const found: string[] = [];
  for (const [list, key] of Object.entries(LISTS)) {
    const kept = await idbGet<unknown>(LISTS_STORE, list).catch(() => null);
    if (!isRecord(kept) || typeof kept.json !== "string" || typeof kept.stamp !== "number") continue;
    found.push(list);
    if (kept.stamp > (typeof stamps[list] === "number" ? stamps[list] : 0)) texts.set(key, kept.json);
  }
  return found;
}

interface Sorted { move: StateItem[]; join: StateItem[]; aside: StateItem[]; same: string[] }

/** The upload records: sent as they are, taken from the database, or joined — by what this browser last sent. */
function sortJoined(item: StateItem, theirs: { text: string; rev: number }, mark: string | undefined, out: Sorted): void {
  if (mark === markOf(theirs.text)) out.move.push({ ...item, base: theirs.rev }); // the database still has what we sent: ours is later
  else if (mark === markOf(item.text)) out.same.push(item.key); // ours is what we sent: theirs is later
  else out.join.push(item);
}

/** Nothing to save: bookkeeping of the browser, an empty store, or the same text. */
const needless = (key: string, text: string, theirs: { text: string } | undefined): boolean => DROPPED.has(key) || text === "" || theirs?.text === text;

function sorted(texts: ReadonlyMap<string, string>, docs: StateDocs, path: string): Sorted {
  const out: Sorted = { move: [], join: [], aside: [], same: [] };
  const marks = parseMarks(texts.get(DOC_SYNC_KEY) ?? null);
  for (const [key, text] of texts) {
    const theirs = docs[key], item = { key, text };
    if (needless(key, text, theirs)) out.same.push(key);
    else if (theirs === undefined || theirs.text === "") out.move.push(item);
    else if (JOINED_KEYS.includes(key)) sortJoined(item, theirs, marks[markKey(key, path)] ?? marks[key], out);
    else out.aside.push(item);
  }
  return out;
}

const missing = (items: readonly StateItem[], docs: StateDocs): number => items.filter((i) => docs[i.key]?.text !== i.text).length;

/** Saved and read back; null = done, else why not. */
async function save(plan: Sorted, path: string, url: string): Promise<{ got: StateGot } | { reason: string }> {
  const put = plan.move.length === 0 ? null : await putState(plan.move, path, url);
  if (put !== null && !put.ok) return { reason: put.reason };
  const aside = plan.aside.length === 0 ? null : await keepAside(`a browser's own copy, ${new Date().toISOString()}`, plan.aside, url);
  if (aside !== null && !aside.ok) return { reason: aside.reason };
  const got = await getState(0, url);
  if (!got.ok) return { reason: got.reason };
  const lost = missing(plan.move, got.value.docs);
  return lost === 0 ? { got: got.value } : { reason: `${lost} of ${plan.move.length} settings were not found in the database after saving` };
}

export async function moveBrowserState(got: StateGot, url: string, skip: (key: string) => boolean): Promise<MoveResult> {
  const texts = browserTexts(skip);
  const lists = await takeNewerLists(texts);
  const none = { ok: true, reason: "", moved: 0, got, joins: [] };
  if (texts.size === 0) return none;
  const plan = sorted(texts, got.docs, got.path);
  const out = plan.move.length + plan.aside.length === 0 ? { got } : await save(plan, got.path, url);
  if ("reason" in out) return { ...none, ok: false, reason: out.reason };
  // the joined ones stay until the join is saved (docsync.ts takes them away)
  for (const key of [...plan.move, ...plan.aside].map((i) => i.key).concat(plan.same)) localStorage.removeItem(key);
  for (const list of lists) await idbDelete(LISTS_STORE, list).catch(() => false);
  return { ok: true, reason: "", moved: plan.move.length, got: out.got, joins: plan.join };
}
