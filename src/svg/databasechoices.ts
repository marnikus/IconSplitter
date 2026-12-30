// databasechoices.ts — what Generate SVG's filters offer on 🗄 Database: the styles its icons have (2026-12-28,
// docs/current/sor/svg-from-database.md; the groups come from library/groupstore). On 📁 Folders they come from the opened folders.
import { STYLE_ID_SEP } from "../lib/svgstyles";
import type { SvgRow } from "./types";

export interface DatabaseChoices { styles: string[] }

export function databaseChoices(rows: readonly SvgRow[]): DatabaseChoices {
  const styles = new Set(rows.flatMap((r) => (r.source.id.includes(STYLE_ID_SEP) ? [r.source.id.slice(r.source.id.indexOf(STYLE_ID_SEP) + STYLE_ID_SEP.length)] : [])));
  return { styles: [...styles].sort() };
}
