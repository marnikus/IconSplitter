// groupstore.ts — the database's groups as every tab on 🗄 Database shows them (2026-12-30,
// docs/current/sor/library-db-groups.md). One list for the whole page: the Group filters, the group names in the rows and
// the "Move to group…" menus all read it. It is read again after every change of the database here, and after each
// change made through it. A rename changes only this list (rows name their group by id); a move tells the lists which
// icons changed. A removal and a move are one Undo step each (`entry`): the database's own journal line takes them back.
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { createGroup, listGroups, moveToGroup, parseGroupUndo, removeGroup, renameGroup, stepGroups, type LibraryGroup } from "../lib/library/groups";
import { isRecord } from "../lib/isrecord";
import { getAppState } from "../state/appstore";
import type { NewEntry } from "../state/HistoryProvider";
import { loadBridgeConfig } from "../upload/configstore";
import { announceLibraryChanged, onLibraryChanged } from "./news";

const EMPTY: readonly LibraryGroup[] = [];
let groups: readonly LibraryGroup[] = EMPTY;
let asked = 0;
const listeners = new Set<() => void>();
const base = (): string => loadBridgeConfig().url;
const isGroup = (g: unknown): g is LibraryGroup => isRecord(g) && Number.isInteger(g.id) && typeof g.name === "string" && Number.isInteger(g.count);
const set = (next: readonly LibraryGroup[]) => { groups = next; for (const fn of [...listeners]) fn(); };

/** The groups as last read; none until the database answered. */
export const groupsNow = (): readonly LibraryGroup[] => groups;

/** Reads the list again; a newer question wins. Answers the reason when the database does not answer. */
export async function refreshGroups(): Promise<string | null> {
  const ticket = ++asked, got = await listGroups(base());
  if (ticket !== asked) return null;
  if (!got.ok) return got.reason;
  const list = Array.isArray(got.value.groups) ? got.value.groups.filter(isGroup) : null; // validated on read: an older helper may answer otherwise
  if (list === null) return "this helper has no groups yet — restart it (run_ftp_bridge.bat)";
  set(list);
  return null;
}

let first: Promise<string | null> | null = null;
/** The first reading, asked once however many rows want it at the same time. */
const readFirst = (): void => { first ??= refreshGroups().finally(() => { first = null; }); };

/** Tests: as after a fresh start. */
export function resetGroups(): void { asked += 1; first = null; set(EMPTY); }

onLibraryChanged(() => { if (listeners.size > 0) void refreshGroups(); });

/** The groups, read when the first one asks. `active` false (📁 Folders): none, and the helper is not asked. */
export function useGroups(active = true): readonly LibraryGroup[] {
  const subscribe = useCallback((fn: () => void) => { if (!active) return () => undefined; listeners.add(fn); return () => { listeners.delete(fn); }; }, [active]);
  const now = useSyncExternalStore(subscribe, groupsNow, groupsNow);
  useEffect(() => { if (active && groupsNow() === EMPTY) readFirst(); }, [active]);
  return active ? now : EMPTY;
}

/** What a change answers: the words to show, whether it was refused, and its Undo step. */
export interface GroupOutcome { ok: boolean; text: string; entry?: NewEntry }
const refused = (what: string, reason: string): GroupOutcome => ({ ok: false, text: `${what} — ${reason}` });

const stepOf = (label: string, seq: number | null | undefined): Pick<GroupOutcome, "entry"> => (typeof seq !== "number" ? {}
  : { entry: { type: "libraryGroups", label, origin: getAppState().tab, ids: [], before: { seq, back: true }, after: { seq, back: false } } });

/** One side of such a step; the lists read the icons it changed again. False = the helper refused: nothing moved. */
export async function applyLibraryGroups(value: unknown): Promise<boolean> {
  const step = parseGroupUndo(value);
  if (step === null) return false;
  const got = await stepGroups(step.seq, step.back, base());
  if (!got.ok) return false;
  if (got.value.ids.length > 0) announceLibraryChanged({ saved: got.value.ids, removed: [] });
  await refreshGroups();
  return true;
}

export async function addGroup(name: string): Promise<GroupOutcome & { id?: number; name?: string }> {
  const got = await createGroup(name, base());
  if (!got.ok) return refused("No group made", got.reason);
  await refreshGroups();
  return { ok: true, text: `Group “${got.value.group.name}” made`, id: got.value.group.id, name: got.value.group.name };
}

export async function renameGroupTo(id: number, name: string): Promise<GroupOutcome> {
  const got = await renameGroup(id, name, base());
  if (!got.ok) return refused("Not renamed", got.reason);
  await refreshGroups();
  return { ok: true, text: `Group renamed to “${got.value.group.name}”` };
}

/** Its icons go to Ungrouped: the lists read those icons again. */
export async function dropGroup(id: number, name: string): Promise<GroupOutcome> {
  const got = await removeGroup(id, base());
  if (!got.ok) return refused("Not removed", got.reason);
  if (got.value.ids.length > 0) announceLibraryChanged({ saved: got.value.ids, removed: [] });
  await refreshGroups();
  return { ok: true, text: `Group “${name}” removed — ${got.value.moved.toLocaleString("en-US")} icon(s) are Ungrouped now (Undo brings it back)`, ...stepOf(`Remove the group “${name}”`, got.value.seq) };
}

export async function moveIcons(ids: readonly string[], group: LibraryGroup): Promise<GroupOutcome> {
  if (ids.length === 0) return { ok: false, text: "Check the icons to move first" };
  const got = await moveToGroup(ids, group.id, base());
  if (!got.ok) return refused("Not moved", got.reason);
  if (got.value.moved > 0) announceLibraryChanged({ saved: ids, removed: [] });
  await refreshGroups();
  const n = got.value.moved, rest = ids.length - n;
  return { ok: true, text: `${n.toLocaleString("en-US")} icon(s) moved to “${group.name}”${rest > 0 ? ` · ${rest.toLocaleString("en-US")} were there already or are not in the database` : ""}`,
    ...stepOf(`Move ${n === 1 ? "1 icon" : `${n.toLocaleString("en-US")} icons`} to “${group.name}”`, got.value.seq) };
}
