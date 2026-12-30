// library/groups.ts — the icons' groups in the library database (2026-12-30, docs/current/sor/library-db-groups.md; user:
// "use only groups and it a virtual group where icons belong but not use any folders"). A group is a name kept in the
// database, nothing else; every icon is in exactly one, "Ungrouped" (id 0) holds the others. The helper owns them
// (tools/bridge/library/groups.mjs); nothing here throws.
import { isRecord } from "../isrecord";
import { ask } from "./client";
import { anyOf, isInverted, parseMultiWhere, pickedOf, type Multi } from "../multifilter";

export interface LibraryGroup { id: number; name: string; count: number }

export const UNGROUPED_ID = 0;
export const UNGROUPED = "Ungrouped";

export const listGroups = (base?: string) => ask<{ groups: LibraryGroup[] }>("/library/groups/list", {}, base);
export const createGroup = (name: string, base?: string) => ask<{ group: { id: number; name: string } }>("/library/groups/create", { name }, base);
export const renameGroup = (id: number, name: string, base?: string) => ask<{ group: { id: number; name: string } }>("/library/groups/rename", { id, name }, base);
/** Its icons go to Ungrouped; no icon is removed. */
export const removeGroup = (id: number, base?: string) => ask<{ moved: number; ids: string[]; seq?: number }>("/library/groups/remove", { id }, base);
/** `group` 0 = Ungrouped. */
export const moveToGroup = (ids: readonly string[], group: number, base?: string) => ask<{ moved: number; seq?: number | null }>("/library/groups/move", { ids, group }, base);
/** Undo (`back`) or Redo of a removed group or a move, by the number of its line in the database's journal. */
export const stepGroups = (seq: number, back: boolean, base?: string) => ask<{ ids: string[] }>("/library/groups/step", { seq, back }, base);

/** One side of a "libraryGroups" Undo step (RULE 13: it comes from the store). */
export function parseGroupUndo(value: unknown): { seq: number; back: boolean } | null {
  return isRecord(value) && Number.isInteger(value.seq) && typeof value.back === "boolean" ? { seq: Number(value.seq), back: value.back } : null;
}

/** The Group filter's options: "all" first, then every group with how many icons it has. */
export function groupOptions(groups: readonly LibraryGroup[]): Array<[string, string]> {
  return [["all", "All groups"], ...groups.map((g): [string, string] => [String(g.id), `${g.name} (${g.count.toLocaleString("en-US")})`])];
}

/** The picks of groups that are there: a group that was removed (or one of another database) must not empty the list. */
export function listedGroupPicks(want: Multi<string> | undefined, groups: readonly LibraryGroup[]): Multi<string> {
  const has = new Set(groups.map((g) => String(g.id))), picked = pickedOf(want, "all").filter((v) => has.has(v));
  if (picked.length === 0) return "all";
  if (isInverted(want)) return { not: picked };
  return picked.length === 1 ? picked[0] : picked;
}

/** Whether an icon of this group (its id; none = Ungrouped) is shown. Picks of groups that are gone are taken away by ui/GroupFilter. */
export function keepsGroup(want: Multi<string> | undefined): (groupId: number | undefined) => boolean {
  if (pickedOf(want, "all").length === 0) return () => true;
  return (groupId) => anyOf(want, "all", (v) => v === String(groupId ?? UNGROUPED_ID));
}

/** The name of an icon's group: the database's list says it; `told`: what the icon's own line said. */
export function groupName(groupId: number | undefined, groups: readonly LibraryGroup[], told?: string): string {
  return groups.find((g) => g.id === (groupId ?? UNGROUPED_ID))?.name ?? (told !== undefined && told !== "" ? told : UNGROUPED);
}

/** The remembered picks (RULE 13): group ids. */
export const parseGroupPick = (raw: unknown): Multi<string> => parseMultiWhere(raw, "all", (v) => /^\d+$/.test(v));
