// styleset.ts — the "Style set" layout's pick (2026-11-30): ONE icon in its
// different styles, a cell each — the base line stroke first, then the styles
// registered for the same icon (`<base id>~<style>`), by name. Only the wanted
// styles are used; cells with no style left stay empty (the list just ends).
// The icon is drawn among those that have the MOST of the wanted styles — or it
// is the one asked for (`of`: a library click, a grid change), or any but the one
// on the sheet (`avoid`: Reshuffle). Pure.
import { anyOf, type Multi } from "../multifilter";
import { baseRowId } from "../svgstyles";
import { ALL_STYLES, BASE_STYLE, styleOfId } from "./iconstyles";

export interface StyleSetPick {
  assets: readonly { id: string }[];
  /** "all", one style or several ("base" = the line stroke). */
  want: Multi<string>;
  capacity: number;
  /** 0 ≤ n < 1 — which of the best icons. */
  rand: () => number;
  excluded?: readonly string[];
  /** Any style of the icon to show — no draw. */
  of?: string;
  /** An icon on the sheet now: another one is drawn when the library has one. */
  avoid?: string;
}

const byStyle = (a: string, b: string): number => (a === BASE_STYLE ? -1 : b === BASE_STYLE ? 1 : a.localeCompare(b));

/** Each icon's wanted styles: base id → its asset ids, base first then by style name. */
export function styleGroups(p: Pick<StyleSetPick, "assets" | "want" | "excluded">): string[][] {
  const out = new Map<string, string[]>();
  const off = new Set(p.excluded ?? []);
  for (const { id } of p.assets) {
    if (off.has(id) || !anyOf(p.want, ALL_STYLES, (s) => styleOfId(id) === s)) continue;
    const base = baseRowId(id);
    out.set(base, [...(out.get(base) ?? []), id]);
  }
  return [...out.values()].map((ids) => ids.sort((a, b) => byStyle(styleOfId(a), styleOfId(b))));
}

export function styleSetIds(p: StyleSetPick): string[] {
  if (p.capacity <= 0) return [];
  const all = styleGroups(p);
  const is = (id: string) => (g: string[]) => baseRowId(g[0]) === baseRowId(id);
  if (p.of !== undefined) return (all.find(is(p.of)) ?? []).slice(0, p.capacity);
  const others = p.avoid === undefined ? all : all.filter((g) => !is(p.avoid ?? "")(g));
  const groups = others.length > 0 ? others : all;
  const most = Math.max(0, ...groups.map((g) => g.length));
  if (most === 0) return [];
  const best = groups.filter((g) => g.length === most);
  const at = Math.min(best.length - 1, Math.floor(p.rand() * best.length));
  return best[at].slice(0, p.capacity);
}
