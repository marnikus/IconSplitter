// lib/library/filelinks.ts — finished files and the icon they were made from, as the database links them (2026-12-26,
// tools/bridge/library/filelinks.mjs, docs/current/sor/library-file-links.md). The database answers only those that are not
// of the icon as it is now; here is what is wrong with each, in words. Pure, but for the two questions.
import { fnv1a32 } from "../pairing";
import { DAMAGED_DRAWINGS, madeDamaged } from "../upload/damagedexports";
import { ask } from "./client";

export interface PairPlace { dir: string; base: string; suffix: string }
export interface FileLink {
  kind: "icon" | "sheet";
  /** The files' own name. */
  name: string;
  /** "older": the icon was redrawn; "declined": it was taken out; "unlinked": the database never had it; "unknown": an older sheet's record names no drawings. */
  state: "current" | "older" | "declined" | "unlinked" | "unknown";
  /** A single icon: the drawing the files show, 16 letters; "" = its record does not say. */
  made?: string;
  /** When the files were made. */
  at: string;
  /** Older: the version they show, and the icon's own now. */
  versions?: [number | null, number];
  /** A sheet: which icons on it. */
  icons?: string[];
  /** A sheet with a declined icon that has no other one in its place yet: it waits for the user (2026-12-28). */
  waits?: true;
  pair?: PairPlace;
}
export interface FileLinksAnswer { links: Record<string, FileLink>; current: number }

/** `pairs`: with the place of each single icon's own file. */
export const askFileLinks = (base?: string, pairs = false) => ask<FileLinksAnswer>("/library/packages/links", { also: [...DAMAGED_DRAWINGS], pairs }, base);
/** The whole export records of these packages. */
export const packageRecords = (ids: readonly string[], base?: string) => ask<{ records: Record<string, unknown> }>("/library/packages/records", { ids }, base);

export type ProblemKind = "older" | "damaged" | "declined" | "unlinked" | "sheetOlder" | "sheetDeclined" | "sheetWaits" | "unknown";
export interface FileProblem { id: string; kind: ProblemKind; link: FileLink }

const SHEET_PROBLEMS: Record<FileLink["state"], ProblemKind | null> = { current: null, older: "sheetOlder", declined: "sheetDeclined", unlinked: "unknown", unknown: "unknown" };

export function problemOf(link: FileLink): ProblemKind | null {
  if (link.kind === "sheet") return link.waits === true ? "sheetWaits" : SHEET_PROBLEMS[link.state];
  if (link.state === "declined" || link.state === "unlinked" || link.state === "unknown") return link.state;
  if (madeDamaged(`sha256:${link.made ?? ""}`, link.at)) return "damaged";
  return link.state === "older" ? "older" : null;
}

const ORDER: readonly ProblemKind[] = ["older", "damaged", "declined", "unlinked", "sheetWaits", "sheetOlder", "sheetDeclined", "unknown"];
/** In the order they are shown. */
export function problemsIn(links: ReadonlyMap<string, FileLink>): FileProblem[] {
  const all = [...links].flatMap(([id, link]): FileProblem[] => { const kind = problemOf(link); return kind === null ? [] : [{ id, kind, link }]; });
  return all.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.link.name.localeCompare(b.link.name));
}

/** Made again here, from the database alone; a sheet is made in the SVG builder. */
export const canUpdate = (p: FileProblem): boolean => p.kind === "older" || p.kind === "damaged";
/** Made again from the sheet as it is now: an icon on it was changed, or another one is in the place of a declined one. */
export const isOldSheet = (p: FileProblem): boolean => p.kind === "sheetOlder" || p.kind === "sheetDeclined";
/** What asks for something to be done. An older sheet whose drawings nobody knows is only named in the list. */
export const asksFor = (p: FileProblem): boolean => p.kind !== "unknown";
/** One problem as it is now: when the icon changes once more, it is another one. */
export const problemMark = ({ id, kind, link }: FileProblem): string => fnv1a32([id, kind, link.made ?? "", link.at, link.versions?.[1] ?? "", ...(link.icons ?? [])].join(" ")).toString(36);

const GROUPS: Record<ProblemKind, [one: string, many: string]> = {
  older: ["made from an older drawing", "made from an older drawing"],
  damaged: ["with parts of the drawing missing", "with parts of the drawing missing"],
  declined: ["of an icon you declined or took back", "of icons you declined or took back"],
  unlinked: ["whose icon the database does not have", "whose icons the database does not have"],
  sheetOlder: ["sheet with a changed icon", "sheets with a changed icon"],
  sheetDeclined: ["sheet whose files show a declined icon", "sheets whose files show a declined icon"],
  sheetWaits: ["sheet with an empty cell: its icon was declined", "sheets with empty cells: their icons were declined"],
  unknown: ["that cannot be checked", "that cannot be checked"],
};
/** "2 made from an older drawing", one for each kind there is. */
export const groupWords = (problems: readonly FileProblem[]): string[] => ORDER.flatMap((kind) => {
  const n = problems.filter((p) => p.kind === kind).length;
  return n === 0 ? [] : [`${n} ${GROUPS[kind][n === 1 ? 0 : 1]}`];
});

const named = (icons: readonly string[] = []): string => `${icons.slice(0, 3).join(", ")}${icons.length > 3 ? ` and ${icons.length - 3} more` : ""}`;
const IN_BUILDER = "open it in the SVG builder and 🗄 Save it to DB again";

function olderWords([made, now]: [number | null, number] = [null, 0]): string {
  if (made === now) return `the drawing was edited after the files were made (version ${now})`;
  return `made from ${made === null ? "an older drawing" : `version ${made}`}, the icon is now version ${now}`;
}

/** What is wrong with one, and what helps. `looked`: its icon was searched for in the open folders. */
export function reasonWords({ kind, link }: FileProblem, looked: boolean): string {
  switch (kind) {
    case "older": return olderWords(link.versions);
    case "damaged": return "an older version of the app lost lines of this drawing while exporting";
    case "declined": return "its icon was declined, or its approval taken back — no stock gets these files";
    case "unlinked": return `its icon is not in the database${looked ? ", and not found in the open folders" : ""}`;
    case "sheetOlder": return `changed since: ${named(link.icons)} — ${IN_BUILDER}`;
    case "sheetDeclined": return `its files still show a declined icon: ${named(link.icons)} — ${IN_BUILDER}`;
    case "sheetWaits": return `${named(link.icons)} left it: put another icon in the empty cell in the SVG builder — its files are then made again by themselves`;
    case "unknown": return `cannot be checked: made before the app noted the drawings — ${IN_BUILDER}`;
  }
}
