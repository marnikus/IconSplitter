// databasechoices.ts — what Generate SVG's filters offer on 🗄 Database: the folder labels and the styles its icons have
// (2026-12-28, docs/current/sor/svg-from-database.md). On 📁 Folders they come from the opened folders.
import { STYLE_ID_SEP } from "../lib/svgstyles";
import type { SvgRow } from "./types";

export interface DatabaseChoices { folders: readonly (string | undefined)[]; styles: string[] }

export function databaseChoices(rows: readonly SvgRow[]): DatabaseChoices {
  const styles = new Set(rows.flatMap((r) => (r.source.id.includes(STYLE_ID_SEP) ? [r.source.id.slice(r.source.id.indexOf(STYLE_ID_SEP) + STYLE_ID_SEP.length)] : [])));
  return { folders: rows.map((r) => r.source.folder), styles: [...styles].sort() };
}
