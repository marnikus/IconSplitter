// folderlabel.ts — the Folder filter on 🗄 Database (2026-12-28, docs/current/sor/library-db-folder-label.md; user: "keep it as
// label from the folder it was taken and added to the DB"). Every icon of the database has its folder's name as a word;
// nothing is opened with it. On 📁 Folders the filter is about the added folders themselves: lib/foldermembers.
import { anyOf, isInverted, parseAnyMulti, pickedOf, type Multi } from "./multifilter";

/** The choice for icons whose folder is not noted. */
export const NO_FOLDER = "(none)";
const valueOf = (label: string | undefined): string => (label === undefined || label === "" ? NO_FOLDER : label);
const namesIn = (label: string): string[] => label.split(/[\\/]/).filter((p) => p !== "");

/** [the label, the text shown], sorted by it; none when there is nothing to choose between. */
export function folderChoices(labels: Iterable<string | undefined>): Array<[string, string]> {
  const values = [...new Set([...labels].map(valueOf))], folders = values.filter((v) => v !== NO_FOLDER);
  if (values.length < 2) return [];
  const short = (v: string) => namesIn(v).slice(-1).join(""), times = new Map<string, number>();
  for (const v of folders) times.set(short(v), (times.get(short(v)) ?? 0) + 1);
  const shown = folders.map((v): [string, string] => [v, (times.get(short(v)) ?? 0) > 1 ? namesIn(v).slice(-2).join(" › ") : short(v)]);
  shown.sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));
  return values.length === folders.length ? shown : [...shown, [NO_FOLDER, "No folder noted"]];
}

/** The picks that some icon really has: one from another database must not empty the list. */
export function listedPicks(want: Multi<string> | undefined, labels: Iterable<string | undefined>): Multi<string> {
  const has = new Set([...labels].map(valueOf)), picked = pickedOf(want, "all").filter((v) => has.has(v));
  if (picked.length === 0) return "all";
  if (isInverted(want)) return { not: picked };
  return picked.length === 1 ? picked[0] : picked;
}

/** Whether an icon with this label is shown; `labels`: those of the whole list. */
export function keepsFolder(want: Multi<string> | undefined, labels: Iterable<string | undefined>): (label: string | undefined) => boolean {
  if (pickedOf(want, "all").length === 0) return () => true;
  const picks = listedPicks(want, labels);
  return (label) => anyOf(picks, "all", (v) => v === valueOf(label));
}

/** The remembered picks (RULE 13). */
export const parseFromFolder = (raw: unknown): Multi<string> => parseAnyMulti(raw, "all");
