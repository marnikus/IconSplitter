// iconcount.ts — how many icons a sheet has, as a filter and as an order of the lists (2026-12-27, user: "wish keep this
// number in DB tables so I can sort in filters by this, in Uploads and SVG builder tabs"). One rule for the SVG builder's
// Final artboards and for Upload; where each takes the number from is its own (svgBuilder/artboardcells.ts,
// stockupload/itemstyle.ts), the database keeps the same as `icon_count` (tools/bridge/library/counts.mjs).
// null = not known: it matches no number and is last in either order. Pure.
import { anyOf, parseMultiWhere, pickedOf, type Multi } from "./multifilter";

export type IconSort = "icons-most" | "icons-fewest";
export const ICON_SORT_OPTIONS: ReadonlyArray<readonly [IconSort, string]> = [["icons-most", "Most icons first"], ["icons-fewest", "Fewest icons first"]];
export const isIconSort = (v: unknown): v is IconSort => ICON_SORT_OPTIONS.some(([k]) => k === v);

/** "1 icon", "18 icons". */
export const iconCountText = (n: number | string): string => `${n} icon${String(n) === "1" ? "" : "s"}`;

/** A stored pick: numbers only (RULE 13). */
export const parseIconCount = (raw: unknown): Multi<string> => parseMultiWhere<string>(raw, "all", (v) => /^\d{1,5}$/.test(v));

export const hasIconCount = (count: number | null, want: Multi<string> | undefined): boolean => anyOf(want, "all", (v) => count !== null && String(count) === v);

/** The dropdown: any number, then each one there is, small to large; a picked one the list lost stays, so it can be unchecked. */
export function iconCountOptions(counts: Iterable<number | null>, want: Multi<string>): Array<[string, string]> {
  const found = new Set(pickedOf(want, "all").map(Number));
  for (const n of counts) if (n !== null) found.add(n);
  return [["all", "Any number"], ...[...found].sort((a, b) => a - b).map((n): [string, string] => [String(n), iconCountText(n)])];
}

export function compareIconCounts(a: number | null, b: number | null, by: IconSort): number {
  if (a === null || b === null) return Number(a === null) - Number(b === null);
  return by === "icons-most" ? b - a : a - b;
}
