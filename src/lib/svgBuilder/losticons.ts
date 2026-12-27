// losticons.ts — an artboard with a deleted icon is not valid until it is fixed (2026-12-26, user: "if icon deleted but
// was in artboard this artboard not valid any more and not allowed to export itself or upload on stock until it fixed";
// docs/current/sor/svg-builder-deleted-icons.md). The artboard remembers each icon that was taken out of "approved" while
// it was on it. The cell keeps the icon's id: nothing is drawn there, and the icon is back by itself once it is approved
// again (Undo). Another icon in the cell fixes the artboard. Files made BEFORE the icon went still show it, so the note
// stays and holds them back until they are made again. Only a decision counts: an icon the library merely does not have
// (another folder, not imported yet) is not deleted. Pure.
import { isRecord } from "../isrecord";
import type { FinalArtboard } from "./artboards";
import { isEmptySlot } from "./slots";

export interface LostIcon { label: string; at: string }
/** Icon id → its name and when it was taken out. */
export type LostIcons = Readonly<Record<string, LostIcon>>;
type Holder = Pick<FinalArtboard, "placedIds" | "lost">;

function losing(a: FinalArtboard, gone: ReadonlyMap<string, string>, at: string): FinalArtboard {
  const placed = new Set(a.placedIds), had = a.lost ?? {};
  const news = [...gone].filter(([id]) => (placed.has(id) || a.heroIconId === id) && !(placed.has(id) && had[id] !== undefined));
  if (news.length === 0) return a;
  return {
    ...a, lost: { ...had, ...Object.fromEntries(news.map(([id, label]) => [id, { label, at }])) },
    lockedIds: a.lockedIds.filter((id) => !gone.has(id)), heroIconId: a.heroIconId !== null && gone.has(a.heroIconId) ? null : a.heroIconId,
  };
}

/** The artboards that have one of these icons (id → its name) remember that it was taken out; every other one stays the same object. */
export const withLost = (artboards: readonly FinalArtboard[], gone: ReadonlyMap<string, string>, at: string): FinalArtboard[] =>
  gone.size === 0 ? [...artboards] : artboards.map((a) => losing(a, gone, at));

function finding(a: FinalArtboard, has: (id: string) => boolean): FinalArtboard {
  const all = Object.entries(a.lost ?? {}), left = all.filter(([id]) => !has(id));
  if (left.length === all.length) return a;
  const { lost: _lost, ...rest } = a;
  return left.length === 0 ? rest : { ...rest, lost: Object.fromEntries(left) };
}

/** Icons that are approved again are not lost any more: they stand in their cells as before. */
export const withFound = (artboards: readonly FinalArtboard[], has: (id: string) => boolean): FinalArtboard[] => artboards.map((a) => finding(a, has));

/** The deleted icons still on it: while there is one, no file of it is made. */
export function deletedOn(a: Holder): LostIcon[] {
  return a.lost === undefined ? [] : [...new Set(a.placedIds)].flatMap((id) => a.lost?.[id] ?? []);
}

/**
 * 🗄 Database (2026-12-28, user: "wait until the user edits and fills all cells then"): the cells of a sheet that lost an
 * icon which still want one, whether the deleted icon's name stands there or it was taken off. A sheet that never lost an
 * icon waits for nothing: its cells were left empty on purpose.
 */
export const openCells = (a: Holder, cells: number): number =>
  (a.lost === undefined ? 0 : cells - a.placedIds.slice(0, cells).filter((id) => !isEmptySlot(id) && a.lost?.[id] === undefined).length);

/** The deleted icons its files show: the ones still on it, and the ones that went after the files were made. */
export function deletedSince(a: Holder, madeAt: string): LostIcon[] {
  return Object.entries(a.lost ?? {}).filter(([id, icon]) => a.placedIds.includes(id) || icon.at > madeAt).map(([, icon]) => icon);
}

/** "“Apple”, “Bread” and 2 more". */
export function deletedWords(labels: readonly string[]): string {
  const names = labels.map((l) => (l === "" ? "an icon" : `“${l}”`));
  if (names.length < 3) return names.join(" and ");
  return names.length === 3 ? `${names[0]}, ${names[1]} and ${names[2]}` : `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}

const lostIconOf = (raw: unknown): LostIcon | null =>
  (isRecord(raw) && typeof raw.label === "string" && typeof raw.at === "string" && !Number.isNaN(Date.parse(raw.at)) ? { label: raw.label.slice(0, 120), at: raw.at.slice(0, 40) } : null);

/** A saved artboard's note; undefined when it has none. */
export function parseLost(raw: unknown): LostIcons | undefined {
  if (!isRecord(raw)) return undefined;
  const good = Object.entries(raw).flatMap(([id, value]) => { const icon = lostIconOf(value); return icon === null ? [] : [[id, icon] as const]; });
  return good.length === 0 ? undefined : Object.fromEntries(good);
}
