// bannerwidth.ts — banner text never leaves the banner's sides (2026-12-01,
// user: "text on banner never out the sides — resize it to the max possible
// size to be in the banner, plus some padding"). Wrapping breaks between words,
// so one long word in a narrow banner ("CONSTRUCTION") was drawn wider than
// the banner. Before anything is laid out, the title and the subtitle each get
// the user's size or — when their widest line would not fit — the LARGEST
// whole size whose widest line fits the banner less a side padding. Never
// bigger than the user's size, never below the size range. The wrap is asked
// again at every size tried (a smaller size may wrap differently). Pure.
import { subtitleLines, titleLines, type Laid } from "./bannertext";
import { inkBox } from "./measure";
import { RANGES } from "./ranges";
import { subtitleStyle, titleStyle } from "./rebalance";

/** The least room kept free at each side of the text. */
export const SIDE_PAD_MIN = 8;
/** The side padding for a banner `width` wide: 5 % of it, at least SIDE_PAD_MIN. */
export const sidePadOf = (width: number): number => Math.max(SIDE_PAD_MIN, Math.round(width * 0.05));

type Which = "title" | "subtitle";

/** The widest line's ink of one text at `size`, wrapped as the banner wraps it at that size. */
function widestAt(a: Laid, side: boolean, which: Which, size: number): number {
  const banner = which === "title" ? { ...a.banner, titleSize: size } : { ...a.banner, subtitleSize: size };
  const at = { ...a, banner };
  const lines = which === "title" ? titleLines(at, side, size) : subtitleLines(at, side);
  const style = which === "title" ? titleStyle(banner) : subtitleStyle(banner);
  return lines.reduce((w, line) => Math.max(w, inkBox(line, size, style).width), 0);
}

/** The largest whole size ≤ `size` whose widest line fits `room` (the range's least size when none does). */
function fitSize(a: Laid, side: boolean, which: Which, room: number): number {
  const size = which === "title" ? a.banner.titleSize : a.banner.subtitleSize;
  const least = (which === "title" ? RANGES.titleSize : RANGES.subtitleSize).min;
  if (widestAt(a, side, which, size) <= room) return size;
  let lo = least, hi = Math.floor(size); // the answer lies in [lo, hi): `hi` does not fit
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (widestAt(a, side, which, mid) <= room) lo = mid; else hi = mid;
  }
  return lo;
}

/** The answers of the last fits, by everything they depend on: a redraw with the same words and sizes measures nothing. */
const fits = new Map<string, { titleSize: number; subtitleSize: number }>();
const FITS_KEPT = 200;

function sizesOf(a: Laid, side: boolean): { titleSize: number; subtitleSize: number } {
  const b = a.banner;
  const key = JSON.stringify([side, a.box.width, a.title, a.subtitle, b.title, b.subtitle, b.titleSize, b.subtitleSize, b.titleWidth, b.subtitleWidth,
    b.titleCase, b.subtitleCase, b.titleFace, b.titleTracking, b.subtitleTracking,
    // how wide the measurer draws a letter now: a font that finishes loading changes it, and the fit with it
    inkBox("M", 100, titleStyle(b)).width, inkBox("M", 100, subtitleStyle(b)).width]);
  const hit = fits.get(key);
  if (hit !== undefined) return hit;
  const room = a.box.width - 2 * sidePadOf(a.box.width);
  const out = { titleSize: fitSize(a, side, "title", room), subtitleSize: fitSize(a, side, "subtitle", room) };
  if (fits.size >= FITS_KEPT) fits.clear();
  fits.set(key, out);
  return out;
}

/** `a` with the title and subtitle sizes that keep every line inside the banner; the same object when both already fit. */
export function widthFitted<T extends Laid>(a: T, side: boolean): T {
  const { titleSize, subtitleSize } = sizesOf(a, side);
  if (titleSize === a.banner.titleSize && subtitleSize === a.banner.subtitleSize) return a;
  return { ...a, banner: { ...a.banner, titleSize, subtitleSize } };
}
