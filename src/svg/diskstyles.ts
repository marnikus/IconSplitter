// diskstyles.ts — Generate SVG's style list read from the folders (2026-11-30).
// Every style pair file the scan found (`_<style>/<stem>.svg.json`, id
// `<row id>~<style>`) names its style; the picker lists exactly those after
// each scan, so no browser has to remember them and a new one needs no
// "Register styles". A style with no pair file left leaves the list (and is
// no longer the picked one). Register styles still WRITES those pair files
// from a style folder's images.
import type { PairMeta } from "../lib/pairmeta";
import { styleOfFolder, STYLE_ID_SEP } from "../lib/svgstyles";
import { setStylePrefs, stylePrefs } from "./styles";

/** Every style a pair file id names, once, by name (an invalid name is not a style). */
export function stylesOnDisk(metas: ReadonlyMap<string, PairMeta>): string[] {
  const found = new Set<string>();
  for (const id of metas.keys()) {
    const at = id.indexOf(STYLE_ID_SEP);
    const style = at < 0 ? null : id.slice(at + STYLE_ID_SEP.length);
    if (style !== null && styleOfFolder(`_${style}`) !== null) found.add(style);
  }
  return [...found].sort((a, b) => a.localeCompare(b));
}

/** After a scan that found rows: the picker's styles become the ones on disk. An empty or unreadable scan changes nothing. */
export function adoptDiskStyles(metas: ReadonlyMap<string, PairMeta>, foundRows: number): void {
  if (foundRows === 0) return;
  const styles = stylesOnDisk(metas);
  const prefs = stylePrefs();
  if (styles.join("\n") === prefs.styles.join("\n")) return;
  const active = prefs.active !== null && styles.includes(prefs.active) ? prefs.active : null;
  setStylePrefs({ ...prefs, styles, active });
}
