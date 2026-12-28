// library/iconhistory.ts — what Generate SVG asks the database for beside the list of icons (2026-12-28,
// docs/current/sor/svg-from-database.md): each icon's pair document and the drawings it had before
// (tools/bridge/library/history.mjs). Nothing here throws: a refusal is an answer with its reason.
import { ask } from "./client";

/** `pair`: the icon's record without the AI pictures' history (null = none was kept); `earlier`: the numbers of its other drawings, newest first. */
export interface IconPair { pair: unknown; earlier: number[] }

export const iconPairs = (base?: string, ids?: readonly string[]) => ask<{ pairs: Record<string, IconPair> }>("/library/icons/pairs", ids === undefined ? {} : { ids }, base);
/** Icon → number → drawing. */
export const iconDrawings = (ids: readonly string[], base?: string) => ask<{ drawings: Record<string, Record<string, string>> }>("/library/icons/drawings", { ids }, base);
/** The icon's similarity index, made in the SVG builder; `saved` 0 = the database does not have the icon. */
export const putIconIndex = (id: string, index: unknown, base?: string) => ask<{ saved: number }>("/library/icons/index", { id, index }, base);
/** That earlier drawing is the icon's current one from now on; `saved` 0 = the database does not have it. */
export const showIconVersion = (id: string, version: number, base?: string) => ask<{ saved: number }>("/library/icons/version", { id, version }, base);
