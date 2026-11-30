// batchpick.ts — the icons of "＋ N Artboards" (2026-11-30): N sheets of one
// template in one click. Every icon of the batch is different — one style of an
// object at most (`apple` and `apple~colored_wiggle` are the same object). The
// least used icons come first (saved + pending use); on equal use the one least
// like the icons already picked wins (max cosine of the image vectors, picked
// greedily). A Style set template gives each sheet a different OBJECT in its
// wanted styles. Only FULL artboards are made (2026-11-30, user): when the
// different icons — or the objects with a wanted style for every cell — run out,
// fewer sheets; `missing` counts those asked but not made. Pure; seeded.
import { dot } from "../iconIndex/similarity";
import { type Multi } from "../multifilter";
import { baseRowId } from "../svgstyles";
import { mulberry32, shuffled } from "./selection";
import { styleGroups } from "./styleset";

export interface BatchInput {
  assets: readonly { id: string }[];
  count: number;
  capacity: number;
  /** Saved + pending use per icon id (missing = never used). */
  uses: ReadonlyMap<string, number>;
  /** The icon's normalised image vector, null when it is not indexed. */
  vectorOf: (id: string) => Float32Array | null;
  excluded?: readonly string[];
  seed: number;
}

export interface BatchResult { sheets: string[][]; missing: number }

interface Item { ids: string[]; base: string; fit: number; uses: number; vec: Float32Array | null }

/** The greedy pool: what is left, and how close each item is to what was picked since the last reset. */
interface Pool { items: Item[]; left: boolean[]; near: number[]; known: boolean[] }

const poolOf = (items: Item[], seed: number): Pool => {
  const mixed = shuffled(items, mulberry32(seed)); // ties fall to a seeded draw
  return { items: mixed, left: mixed.map(() => true), near: mixed.map(() => 0), known: mixed.map(() => false) };
};

function resetNear(p: Pool): void {
  p.near.fill(0);
  p.known.fill(false);
}

/** Unindexed items count as the average closeness of the indexed ones (never a free win). */
function unknownNear(p: Pool): number {
  let sum = 0, n = 0;
  p.items.forEach((_, i) => { if (p.left[i] && p.known[i]) { sum += p.near[i]; n += 1; } });
  return n === 0 ? 0 : sum / n;
}

/** Most fit first, then least used, then least similar; the earliest (seeded) on a full tie. */
function pickOne(p: Pool): number {
  const guess = unknownNear(p);
  let best = -1;
  const key = (i: number) => [-p.items[i].fit, p.items[i].uses, p.known[i] ? p.near[i] : guess];
  for (let i = 0; i < p.items.length; i += 1) {
    if (!p.left[i]) continue;
    if (best < 0 || lexLess(key(i), key(best))) best = i;
  }
  return best;
}

function lexLess(a: number[], b: number[]): boolean {
  for (let k = 0; k < a.length; k += 1) if (a[k] !== b[k]) return a[k] < b[k];
  return false;
}

/** The item leaves the pool with every other style of its object; the rest learn how close they are to it. */
function take(p: Pool, at: number): Item {
  const got = p.items[at];
  p.items.forEach((it, i) => {
    if (!p.left[i]) return;
    if (it.base === got.base) { p.left[i] = false; return; }
    if (it.vec === null || got.vec === null) return;
    p.near[i] = Math.max(p.known[i] ? p.near[i] : 0, dot(it.vec, got.vec));
    p.known[i] = true;
  });
  return got;
}

const usesOf = (input: BatchInput, ids: readonly string[]) => ids.reduce((s, id) => s + (input.uses.get(id) ?? 0), 0);

/** Up to N full sheets of different icons; it stops at the first sheet the library cannot fill. */
export function batchSheets(input: BatchInput): BatchResult {
  const off = new Set(input.excluded ?? []);
  const items = input.assets.filter((a) => !off.has(a.id))
    .map((a): Item => ({ ids: [a.id], base: baseRowId(a.id), fit: 1, uses: usesOf(input, [a.id]), vec: input.vectorOf(a.id) }));
  const pool = poolOf(items, input.seed);
  const sheets: string[][] = [];
  for (let s = 0; s < input.count; s += 1) {
    resetNear(pool); // dissimilar within each sheet
    const sheet: string[] = [];
    for (let at = pickOne(pool); at >= 0 && sheet.length < input.capacity; at = sheet.length < input.capacity ? pickOne(pool) : -1) sheet.push(take(pool, at).ids[0]);
    if (sheet.length < input.capacity) break; // never a half-filled artboard
    sheets.push(sheet);
  }
  return { sheets, missing: input.count - sheets.length };
}

/** Style set: each sheet one different object with a wanted style for EVERY cell; fewer sheets when such objects run out. */
export function styleSetSheets(input: BatchInput & { want: Multi<string> }): BatchResult {
  const groups = styleGroups({ assets: input.assets, want: input.want, excluded: input.excluded });
  const items = groups.filter((ids) => ids.length >= input.capacity).map((ids): Item => ({ ids, base: baseRowId(ids[0]), fit: Math.min(ids.length, input.capacity),
    uses: usesOf(input, ids), vec: input.vectorOf(ids[0]) }));
  const pool = poolOf(items, input.seed); // never reset: the objects differ across the batch
  const sheets: string[][] = [];
  for (let at = pickOne(pool); at >= 0 && sheets.length < input.count; at = sheets.length < input.count ? pickOne(pool) : -1) {
    sheets.push(take(pool, at).ids.slice(0, input.capacity));
  }
  return { sheets, missing: input.count - sheets.length };
}
