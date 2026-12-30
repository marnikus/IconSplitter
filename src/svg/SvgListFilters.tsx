// SvgListFilters.tsx — the list's own controls: what to show, in which order, and
// the ONE direction arrow (2026-11-02). Split out of SvgControls so the order
// rules (including the two created-times) are not buried in the provider card,
// and so the arrow the user flips applies to whichever order and filter is in
// force rather than to one hard-wired default.
import { Select } from "../ui/fields";
import { STATE_SORT_OPTIONS } from "../lib/statesort";
import { sortDirOf, type SvgDir, type SvgListFilter, type SvgSort } from "../lib/svglist";
import { REVIEW_LABEL, REVIEW_STATUSES } from "../lib/svgmodel";

/** Every review status, in the model's order, under its one label. */
const REVIEW_OPTIONS: [string, string][] = [["all", "All reviews"], ...REVIEW_STATUSES.map((s): [string, string] => [s, REVIEW_LABEL[s]])];
import SearchField from "../ui/SearchField";
import MultiSelect from "../ui/MultiSelect";
import { useStylePrefs } from "./styles";
import type { DirHandleLike } from "../lib/fs";
import { folderLabels } from "../lib/foldermembers";
import GroupFilter from "../ui/GroupFilter";
import type { DatabaseChoices } from "./databasechoices";

/**
 * Folder filter (2026-12-03, user): with two or more folders added as root, show only the items of the
 * picked ones. It only HIDES rows — unchecking a folder in the Folders menu takes it out of the scan.
 */
function FolderFilterSelect({ root, filter, onFilter }: { root: DirHandleLike | null; filter: SvgListFilter; onFilter: (patch: Partial<SvgListFilter>) => void }) {
  const options = folderLabels(root);
  if (options.length === 0) return null;
  return <MultiSelect label="Folder" testid="svg-filter-folder" value={filter.folders ?? "all"}
    options={[["all", "All folders"], ...options]}
    onChange={(v) => onFilter({ folders: v as SvgListFilter["folders"] })} />;
}

const AI_STATES: [string, string][] = [["ai", "AI source"], ["svg", "SVG generated"], ["both", "Both (AI + SVG)"]];

/** Style filter (2026-11-16): filter by style (Base · Line Stroke or registered styles) and/or state (AI source, SVG generated, both). */
function StyleFilterSelect({ filter, own, onFilter }: { filter: SvgListFilter; own: readonly string[] | undefined; onFilter: (patch: Partial<SvgListFilter>) => void }) {
  const prefs = useStylePrefs(), styles = own ?? prefs.styles; // on 🗄 Database those its icons have
  const options: [string, string][] = [
    ["all", "All styles"],
    ["base", "Base · Line Stroke"],
    ...styles.map((s): [string, string] => [`style:${s}`, s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())]),
    ...(own === undefined ? AI_STATES : []),
  ];
  return <MultiSelect label="Style" testid="svg-filter-style" value={filter.style}
    options={options}
    onChange={(v) => onFilter({ style: v as SvgListFilter["style"] })} />;
}

function GenerationFilter({ filter, onFilter }: { filter: SvgListFilter; onFilter: (patch: Partial<SvgListFilter>) => void }) {
  return <MultiSelect label="Generation" testid="svg-filter-generation" value={filter.generation}
    options={[["all", "All states"], ["not-generated", "Not generated"], ["generating", "Generating"], ["generated", "Generated"], ["failed", "Failed"]]}
    onChange={(v) => onFilter({ generation: v as SvgListFilter["generation"] })} />;
}

/** Every order the list offers: files, time, cost, status and the two groups. */
const SORT_OPTIONS: [SvgSort, string][] = [
  ["date", "Newest generated"],
  ["svg-created", "SVG created (file time)"],
  ["ai-created", "AI source created"],
  ["name", "Filename"],
  ["generation", "Generation status"],
  ["review", "Review status"],
  ["cost", "Cost"],
  ...STATE_SORT_OPTIONS,
];

/**
 * The one direction arrow: it reverses whichever order is in force, before or
 * after a filter, so the user never has to guess what "descending" means for a
 * sort. The label says it out loud and the arrow shows it.
 */
function SortDirection({ dir, onDir }: { dir: SvgDir; onDir: (d: SvgDir) => void }) {
  const next: SvgDir = dir === "asc" ? "desc" : "asc";
  return (
    <button type="button" className="svg-btn" data-testid="svg-sort-dir" data-dir={dir}
      aria-label={`Sort direction: ${dir === "asc" ? "ascending" : "descending"} — click for ${next === "asc" ? "ascending" : "descending"}`}
      title={`Sort direction: ${dir === "asc" ? "ascending (A→Z, oldest, lowest)" : "descending (Z→A, newest, highest)"}`}
      onClick={() => onDir(next)}>
      {dir === "asc" ? "↑ Ascending" : "↓ Descending"}
    </button>
  );
}

export default function SvgListFilters({ root = null, database = null, filter, sort, sortDir, shown, total, onFilter, onSort, onSortDir, onClear }: {
  root?: DirHandleLike | null; /** What there is to choose from on 🗄 Database; null = 📁 Folders. */ database?: DatabaseChoices | null; filter: SvgListFilter; sort: SvgSort; sortDir: SvgDir; shown: number; total: number;
  onFilter: (patch: Partial<SvgListFilter>) => void; onSort: (s: SvgSort) => void;
  onSortDir: (d: SvgDir) => void; onClear: () => void;
}) {
  const dir = sortDirOf(sort, sortDir);
  return (
    <div className="svg-filters">
      {database === null && <GenerationFilter filter={filter} onFilter={onFilter} />}
      <MultiSelect label="Review" testid="svg-filter-review" value={filter.review}
        options={REVIEW_OPTIONS}
        onChange={(v) => onFilter({ review: v as SvgListFilter["review"] })} />
      <StyleFilterSelect filter={filter} own={database?.styles} onFilter={onFilter} />
      {database === null ? <FolderFilterSelect root={root} filter={filter} onFilter={onFilter} />
        : <GroupFilter testid="svg-filter-group" value={filter.group} onChange={(group) => onFilter({ group })} />}
      <Select label="Sort by" testid="svg-sort" value={sort}
        options={SORT_OPTIONS}
        onChange={(v) => onSort(v as SvgSort)} />
      <SortDirection dir={dir} onDir={onSortDir} />
      <SearchField testid="svg-search" value={filter.search} placeholder={database === null ? "Filename, folder, version or status…" : "Filename, group, version or status…"}
        onChange={(search) => onFilter({ search })} />
      <span className="svg-result-copy" data-testid="svg-shown">Showing {shown} of {total}</span>
      <button type="button" className="svg-btn" data-testid="svg-clear-filters" onClick={onClear}>× Clear filters</button>
    </div>
  );
}


