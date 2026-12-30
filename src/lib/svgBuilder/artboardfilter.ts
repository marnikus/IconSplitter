// artboardfilter.ts — the filters of the SVG builder's Final artboards list
// (2026-12-08, user: "add filters to the SVG builder, same as SVG to upload but
// with parameters that make sense here"). The same multi-choice shape as every
// list tab (lib/multifilter: "all", one value or several — a row passes on ANY
// picked value; the groups combine with AND), over what an artboard really has:
//   Metadata   none / draft / edited / invalid / accepted
//   Exported   yes / not yet
//   Icons      every cell filled / has empty cells / no icons
//   Number     how many icons it shows (lib/iconcount.ts, 2026-12-27)
//   File name  has an upload file name / still the working name
//   Search     name, banner title, id, template, upload file name, metadata text
//   Created    From–to, its own `created` day (lib/createdrange, 2026-12-29); no real time = in no range
//   Problems   ⚠ Problems only (2026-12-29): `artboardProblem` finds one (the rule of Problems first)
//   Changed    ↻ Changed only (2026-12-30): its database note says ↻ Changed — a fact the caller hands in (`dbChanged`)
// `sort` is the order of what is left, no filter: it hides nothing.
// Pure (RULE 3/8). The list, its header checkbox and its gestures read the same
// result through svgBuilder/artboardview.ts.

import { ANY_CREATED, inCreatedRange, isAnyCreated, parseCreatedRange, type CreatedRange } from "../createdrange";
import { isCreatedSort, timeOf, type CreatedSort } from "../createdtime";
import { hasIconCount, isIconSort, parseIconCount, type IconSort } from "../iconcount";
import { isRecord } from "../isrecord";
import { anyOf, isAllPicked, parseMulti, type Multi } from "../multifilter";
import { matchesSearch } from "../textsearch";
import { iconsShown } from "./artboardcells";
import { artboardIcons, type FinalArtboard } from "./artboards";
import { deletedOn, openCells } from "./losticons";

export type ArtboardMetaPick = "all" | "none" | "draft" | "edited" | "invalid" | "accepted";
export type ArtboardExportPick = "all" | "yes" | "no";
export type ArtboardIconsPick = "all" | "full" | "gaps" | "none";
export type ArtboardNamePick = "all" | "custom" | "work";
/** "template" = as its template keeps them; "problems" = what needs the user's hand on top; created newest / oldest first (2026-12-29). */
export type ArtboardSort = "template" | "problems" | IconSort | CreatedSort;

export interface ArtboardFilter {
  metadata: Multi<ArtboardMetaPick>;
  exported: Multi<ArtboardExportPick>;
  icons: Multi<ArtboardIconsPick>;
  iconCount: Multi<string>;
  fileName: Multi<ArtboardNamePick>;
  search: string;
  /** The days it was created on (lib/createdrange); both open = any. */
  created: CreatedRange;
  /** ⚠ Problems only: the sheets `artboardProblem` finds a problem in. */
  problemsOnly: boolean;
  /** ↻ Changed only: the sheets whose database note says ↻ Changed (`ArtboardFacts.dbChanged`). */
  changedOnly: boolean;
  sort: ArtboardSort;
}

/** What the filter needs beside the artboard itself (its template's grid and name, the name its files will carry). */
export interface ArtboardFacts {
  /** The cells its picture draws (artboardcells.ts `drawnCells`). */
  cells: number;
  /** Every icon of the library; null or absent = nothing read yet. */
  known?: ReadonlySet<string> | null;
  uploadName: string | null;
  templateName: string;
  /** Its database note says ↻ Changed (svgBuilder/artboardchanged.ts); absent = not known, so not changed. */
  dbChanged?: boolean;
  /** 🗄 Database: the sheet's folder is not searched (2026-12-30, no folder there). */
  noFolder?: boolean;
}

export const DEFAULT_ARTBOARD_FILTER: ArtboardFilter = { metadata: "all", exported: "all", icons: "all", iconCount: "all", fileName: "all", search: "", created: ANY_CREATED, problemsOnly: false, changedOnly: false, sort: "template" };

/** The dropdowns' options, "all" first (ui/MultiSelect). */
export const ARTBOARD_META_OPTIONS: ReadonlyArray<readonly [ArtboardMetaPick, string]> = [
  ["all", "All metadata"], ["none", "No metadata"], ["draft", "Draft"], ["edited", "Edited"], ["invalid", "Invalid"], ["accepted", "Accepted"],
];
export const ARTBOARD_EXPORT_OPTIONS: ReadonlyArray<readonly [ArtboardExportPick, string]> = [
  ["all", "All"], ["yes", "Exported"], ["no", "Not exported"],
];
export const ARTBOARD_ICONS_OPTIONS: ReadonlyArray<readonly [ArtboardIconsPick, string]> = [
  ["all", "All"], ["full", "Every cell filled"], ["gaps", "Has empty cells"], ["none", "No icons"],
];
export const ARTBOARD_NAME_OPTIONS: ReadonlyArray<readonly [ArtboardNamePick, string]> = [
  ["all", "All"], ["custom", "Upload name set"], ["work", "Working name"],
];

const valuesOf = <T extends string>(options: ReadonlyArray<readonly [T, string]>): T[] => options.map(([v]) => v);

/** A stored filter, field by field; anything unknown is the default (RULE 13). */
export function parseArtboardFilter(raw: unknown): ArtboardFilter {
  if (!isRecord(raw)) return { ...DEFAULT_ARTBOARD_FILTER };
  return {
    metadata: parseMulti(raw.metadata, valuesOf(ARTBOARD_META_OPTIONS), "all"),
    exported: parseMulti(raw.exported, valuesOf(ARTBOARD_EXPORT_OPTIONS), "all"),
    icons: parseMulti(raw.icons, valuesOf(ARTBOARD_ICONS_OPTIONS), "all"),
    iconCount: parseIconCount(raw.iconCount),
    fileName: parseMulti(raw.fileName, valuesOf(ARTBOARD_NAME_OPTIONS), "all"),
    search: typeof raw.search === "string" ? raw.search.slice(0, 120) : "",
    created: parseCreatedRange(raw.created),
    problemsOnly: raw.problemsOnly === true,
    changedOnly: raw.changedOnly === true,
    sort: raw.sort === "problems" || isIconSort(raw.sort) || isCreatedSort(raw.sort) ? raw.sort : "template",
  };
}

/** True when anything narrows the list. */
export function isFilteringArtboards(f: ArtboardFilter): boolean {
  return f.search.trim() !== "" || !isAllPicked(f.metadata, "all") || !isAllPicked(f.exported, "all")
    || !isAllPicked(f.icons, "all") || !isAllPicked(f.iconCount, "all") || !isAllPicked(f.fileName, "all") || !isAnyCreated(f.created) || f.problemsOnly
    || f.changedOnly;
}

/** No metadata yet and metadata still empty are one state to the user: nothing generated. */
function metaPickOf(a: FinalArtboard): ArtboardMetaPick {
  const state = a.metadata?.state ?? "empty";
  return state === "empty" ? "none" : state;
}

/** The rank of a sheet without a problem. */
export const NO_ARTBOARD_PROBLEM = 2;

/** 0 = an empty cell of a deleted icon: no file of it is made; 1 = its texts did not pass; 2 = nothing. */
export function artboardProblem(a: FinalArtboard, cells: number): number {
  if (openCells(a, cells) > 0 || deletedOn(a).length > 0) return 0;
  return metaPickOf(a) === "invalid" ? 1 : NO_ARTBOARD_PROBLEM;
}

/** Has the sheet any problem at all? (⚠ Problems only) */
export const hasArtboardProblem = (a: FinalArtboard, cells: number): boolean => artboardProblem(a, cells) < NO_ARTBOARD_PROBLEM;

/** As the picture shows it: a cell whose icon the library does not have is empty; "none" = no icon was ever placed. */
function iconsPickOf(a: FinalArtboard, { cells, known }: ArtboardFacts): ArtboardIconsPick {
  if (artboardIcons(a).length === 0) return "none";
  return iconsShown(a, cells, known ?? null) >= cells ? "full" : "gaps";
}

function inSearch(a: FinalArtboard, query: string, facts: ArtboardFacts): boolean {
  const m = a.metadata;
  return matchesSearch(query, [a.name, a.title, a.subtitle, a.id, facts.templateName, facts.uploadName, facts.noFolder === true ? null : a.folder, m?.title, m?.description, m?.tags ?? []]);
}

/** The two icon filters: Icons (full / gaps / none) and Number of icons, both as the picture shows them. */
function inIconFilters(a: FinalArtboard, f: ArtboardFilter, facts: ArtboardFacts): boolean {
  return anyOf(f.icons, "all", (w) => iconsPickOf(a, facts) === w)
    && (isAllPicked(f.iconCount, "all") || hasIconCount(iconsShown(a, facts.cells, facts.known ?? null), f.iconCount));
}

/** The two boxes beside the Sort: ⚠ Problems only and ↻ Changed only. */
function inOnlyBoxes(a: FinalArtboard, f: ArtboardFilter, facts: ArtboardFacts): boolean {
  return (!f.problemsOnly || hasArtboardProblem(a, facts.cells)) && (!f.changedOnly || facts.dbChanged === true);
}

export function matchesArtboard(a: FinalArtboard, f: ArtboardFilter, facts: ArtboardFacts): boolean {
  return anyOf(f.metadata, "all", (w) => metaPickOf(a) === w)
    && anyOf(f.exported, "all", (w) => (a.exportedAt !== null) === (w === "yes"))
    && inIconFilters(a, f, facts)
    && anyOf(f.fileName, "all", (w) => (facts.uploadName !== null && facts.uploadName !== "") === (w === "custom"))
    && inSearch(a, f.search, facts)
    && inCreatedRange(timeOf(a.created), f.created)
    && inOnlyBoxes(a, f, facts);
}
