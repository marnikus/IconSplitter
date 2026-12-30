// library/iconhistory.ts — what Generate SVG asks the database for beside the list of icons (2026-12-28,
// docs/current/sor/svg-from-database.md): each icon's pair document and the drawings it had before
// (tools/bridge/library/history.mjs). Nothing here throws: a refusal is an answer with its reason.
import { ask, askFile } from "./client";

/**
 * `pair`: the icon's record (null = none was kept), the AI pictures' history in it only when the database has its pictures;
 * `earlier`: the numbers of its other drawings, newest first; `pictures`: the paths of the AI pictures the database has.
 */
export interface IconPair { pair: unknown; earlier: number[]; pictures?: string[] }

/** What an import of icons' files did (tools/bridge/library/iconfiles.mjs). */
export interface IconFilesImport { icons: number; notInDatabase: number; drawings: number; pictures: number; kept: number; missing: number }

export const iconPairs = (base?: string, ids?: readonly string[]) => ask<{ pairs: Record<string, IconPair> }>("/library/icons/pairs", ids === undefined ? {} : { ids }, base);
/** Icon → number → drawing. */
export const iconDrawings = (ids: readonly string[], base?: string) => ask<{ drawings: Record<string, Record<string, string>> }>("/library/icons/drawings", { ids }, base);
/** The icon's similarity index, made in the SVG builder; `saved` 0 = the database does not have the icon. */
export const putIconIndex = (id: string, index: unknown, base?: string) => ask<{ saved: number }>("/library/icons/index", { id, index }, base);
/** That earlier drawing is the icon's current one from now on; `saved` 0 = the database does not have it. */
export const showIconVersion = (id: string, version: number, base?: string) => ask<{ saved: number }>("/library/icons/version", { id, version }, base);
/** Every SVG version and AI picture of these icons, from the folder each was taken from, into the database. */
export const importIconFiles = (ids: readonly string[], base?: string) => ask<IconFilesImport>("/library/icons/import-files", { ids }, base);
/** One AI picture of an icon, as it was imported: the file itself. */
export const iconPicture = (id: string, path: string, base?: string) => askFile("/library/icons/picture", { id, path, raw: true }, base);
