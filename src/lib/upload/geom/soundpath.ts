// soundpath.ts — can every path of a drawing be read to its end (2026-12-26)? A path with a broken
// number ("NaN") or a command cut short draws only up to that place in a browser, and the optimizer
// drops the rest without a word: the exported file would miss a part of the icon. Such a drawing is
// refused by name before anything is built from it. Pure.
import { isWholeCommand, tokenizePath } from "./path";

/** Anything outside the path grammar's letters, digits and separators. */
const FOREIGN = /[^\s,.\d+\-eEMLHVCSQTAZmlhvcsqtaz]/;

/** True when the path data has a sign it may not have, or a command without all its numbers. */
export function isBrokenPath(d: string): boolean {
  if (d.trim() === "none") return false;
  return FOREIGN.test(d) || !tokenizePath(d).every(isWholeCommand);
}

/** Why the drawing cannot be exported whole; null when every path is sound. */
export function brokenPathReason(root: Element): string | null {
  const broken = Array.from(root.getElementsByTagName("path")).some((el) => isBrokenPath(el.getAttribute("d") ?? ""));
  return broken ? "a path of this drawing has broken numbers, so a part of the icon would be missing — choose another version or draw that part again" : null;
}
