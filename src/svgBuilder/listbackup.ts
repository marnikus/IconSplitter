// listbackup.ts — the builder's lists also live in the browser's DATABASE
// (2026-12-08, user: "registration was not fixed… first restart reset it and I
// need to register all again"). The lists of templates and final artboards were
// kept only in localStorage — about 5 MB shared by everything this app stores.
// When it is full the browser refuses the save, and a restart brings back the
// last list that still fitted: whatever was registered since is gone.
//
// Now every save ALSO goes to IndexedDB (no such limit), with a stamp. The same
// stamp is written beside the localStorage copy only when that copy was really
// stored. At start `restoreNewerLists` compares the two: a database copy with a
// newer stamp is the truth and replaces what localStorage brought back. One read
// at start, one list in memory, as before.
//
// Since 2026-12-24 the lists are in the library database like everything the app
// saves (state/dbstate.ts), which has no such limit: then there is no second copy.
import { idbGet, idbPut, LISTS_STORE } from "../batch/store";
import { parseArtboards, type FinalArtboard } from "../lib/svgBuilder/artboards";
import { parseTemplates, type SheetTemplate } from "../lib/svgBuilder/templates";
import { currentDatabase } from "../state/dbstate";
import { readKey, writeKey } from "../state/safestorage";

export type ListName = "artboards" | "templates";
interface Kept { stamp: number; json: string }

export const LIST_STAMPS_KEY = "iconSplitter.svgBuilder.listStamps.v1";
let last = 0;
let pending: Promise<unknown> = Promise.resolve();

function stamps(): Record<string, number> {
  try {
    const raw: unknown = JSON.parse(readKey(LIST_STAMPS_KEY) ?? "{}");
    return typeof raw === "object" && raw !== null ? raw as Record<string, number> : {};
  } catch {
    return {};
  }
}

const stampOf = (list: ListName): number => { const n = stamps()[list]; return typeof n === "number" && Number.isFinite(n) ? n : 0; };

/**
 * One save: the list's JSON into the database, stamped; the stamp beside the localStorage copy when `stored` says
 * that copy was written. Answers whether the DATABASE kept it.
 */
export function backupList(list: ListName, json: string, stored: boolean): Promise<boolean> {
  if (currentDatabase() !== null) return Promise.resolve(stored);
  last = Math.max(last + 1, Date.now(), stampOf(list) + 1);
  const stamp = last;
  if (stored) writeKey(LIST_STAMPS_KEY, JSON.stringify({ ...stamps(), [list]: stamp }));
  const put = pending.then(() => idbPut(LISTS_STORE, list, { stamp, json } satisfies Kept)).catch(() => false);
  pending = put;
  return put;
}

/** Every save so far has reached the database (tests; the start waits for nothing else). */
export const listBackupsSettled = (): Promise<unknown> => pending;

async function newer(list: ListName): Promise<string | null> {
  const kept = await idbGet<Kept>(LISTS_STORE, list).catch(() => null);
  if (kept === null || kept === undefined || typeof kept.json !== "string" || typeof kept.stamp !== "number") return null;
  return kept.stamp > stampOf(list) ? kept.json : null;
}

const parsed = (json: string): unknown => { try { return JSON.parse(json) as unknown; } catch { return null; } };

/**
 * At start: the lists the database holds when they are NEWER than what localStorage brought back (its save was
 * refused) — null when localStorage is current. `current` is what the app loaded; a list that is not newer stays.
 */
export async function restoreNewerLists(current: { templates: readonly SheetTemplate[]; artboards: readonly FinalArtboard[] }): Promise<{ templates: SheetTemplate[]; artboards: FinalArtboard[] } | null> {
  if (currentDatabase() !== null) return null;
  const [t, a] = await Promise.all([newer("templates"), newer("artboards")]);
  if (t === null && a === null) return null;
  const templates = t === null ? [...current.templates] : parseTemplates(parsed(t));
  const ids = new Set(templates.map((x) => x.id));
  const artboards = a === null ? current.artboards.filter((x) => ids.has(x.templateId)) : parseArtboards(parsed(a), ids);
  return { templates, artboards };
}
