// multifilter.ts — multi-choice list filters, shared by every tab (2026-11-06).
// A filter dropdown's value is its "all" value (no filter), ONE value (the old
// single-choice shape — stored filters and history entries stay valid) or
// several values; a row passes when it matches ANY picked value. Each tab keeps
// its own single-value test and wraps it with `anyOf`. Pure (RULE 3/8).
//
// INVERTED (2026-12-08, user: "select Adobe Stock, click Invert, get all items
// that are not Adobe Stock"): `{ not: [...] }` keeps the picked values and
// passes the rows that match NONE of them. It is a mode, not a ticked
// complement: a row with Adobe + another badge is left out too, and an option
// that appears later (a new badge) needs no new tick.

/** The picked values turned around: a row passes when it matches none of them. */
export interface NotMulti<T extends string> { readonly not: readonly T[] }

/** "all", one value, several, or several inverted. */
export type Multi<T extends string> = T | readonly T[] | NotMulti<T>;

export function isInverted<T extends string>(want: Multi<T> | undefined): want is NotMulti<T> {
  return typeof want === "object" && want !== null && !Array.isArray(want);
}

/** The picked (ticked) values, inverted or not; empty means everything passes. */
export function pickedOf<T extends string>(want: Multi<T> | undefined, all: T): readonly T[] {
  if (want === undefined) return [];
  if (typeof want === "string") return want === all ? [] : [want];
  return (isInverted(want) ? want.not : want).filter((v) => v !== all);
}

/** True when nothing narrows the list. */
export function isAllPicked<T extends string>(want: Multi<T> | undefined, all: T): boolean {
  return pickedOf(want, all).length === 0;
}

/** A row passes when nothing is picked or `test` holds for ANY picked value — for NONE when inverted. */
export function anyOf<T extends string>(want: Multi<T> | undefined, all: T, test: (one: T) => boolean): boolean {
  const picked = pickedOf(want, all);
  if (picked.length === 0) return true;
  return picked.some(test) !== isInverted(want);
}

/** The stored shape of some picked values: none → all, one → that value, else the list; inverted → `{ not }`. */
function shaped<T extends string>(picked: readonly T[], all: T, inverted: boolean): Multi<T> {
  if (picked.length === 0) return all;
  if (inverted) return { not: picked };
  return picked.length === 1 ? picked[0] : picked;
}

/** One click on an option: "all" resets; any other value is added or removed (option order kept). */
export function toggleMulti<T extends string>(want: Multi<T>, value: T, all: T, options: readonly T[]): Multi<T> {
  if (value === all) return all;
  const now = new Set(pickedOf(want, all));
  if (now.has(value)) now.delete(value);
  else now.add(value);
  const ordered = [...options.filter((o) => now.has(o)), ...[...now].filter((v) => !options.includes(v))];
  // Every option ticked is the same as no filter — but "none of them" (inverted) is not.
  if (!isInverted(want) && options.length > 1 && options.every((o) => now.has(o))) return all;
  return shaped(ordered, all, isInverted(want));
}

/** The Invert checkbox: the same picked values, turned around (nothing picked has nothing to invert). */
export function invertMulti<T extends string>(want: Multi<T> | undefined, all: T): Multi<T> {
  return shaped(pickedOf(want, all), all, !isInverted(want));
}

/** A value that no longer exists (a deleted badge) leaves the filter. */
export function dropFromMulti<T extends string>(want: Multi<T>, value: T, all: T): Multi<T> {
  return shaped(pickedOf(want, all).filter((v) => v !== value), all, isInverted(want));
}

/** The list part of a stored value and whether it was stored inverted. */
function storedList(raw: unknown): { list: unknown; inverted: boolean } {
  const inverted = typeof raw === "object" && raw !== null && !Array.isArray(raw);
  return { list: inverted ? (raw as { not?: unknown }).not : raw, inverted };
}

/** A stored value, kept value by value: one, several, maybe inverted; nothing kept = all (RULE 13). */
export function parseMultiWhere<T extends string>(raw: unknown, all: T, keep: (v: string) => boolean): Multi<T> {
  const ok = (v: unknown): v is T => typeof v === "string" && v !== all && keep(v);
  if (typeof raw === "string") return ok(raw) ? raw : all;
  const { list, inverted } = storedList(raw);
  if (!Array.isArray(list)) return all;
  return shaped([...new Set(list.filter(ok))], all, inverted);
}

/** A stored value: one allowed value, or a list of them (unknown ones dropped), maybe inverted; else all. */
export function parseMulti<T extends string>(raw: unknown, allowed: readonly T[], all: T): Multi<T> {
  return parseMultiWhere(raw, all, (v) => allowed.includes(v as T));
}

/** "Generating + Generated" ("Not Generating + Generated" when inverted); "" when nothing is picked. */
export function multiText<T extends string>(want: Multi<T> | undefined, all: T, labelOf: (v: T) => string = (v) => v): string {
  const text = pickedOf(want, all).map(labelOf).join(" + ");
  return text !== "" && isInverted(want) ? `Not ${text}` : text;
}

/** A stored value whose options are not fixed (badge ids): any string, or a list of strings, maybe inverted. */
export function parseAnyMulti(raw: unknown, all: string): Multi<string> {
  return parseMultiWhere(raw, all, (v) => v !== "");
}
