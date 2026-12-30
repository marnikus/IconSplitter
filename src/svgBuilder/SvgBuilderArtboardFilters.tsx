// SvgBuilderArtboardFilters.tsx — the filter bar above the Final artboards head
// (2026-12-08, user: "add filters to the SVG builder, same as SVG to upload…
// above the head"). The same controls as every list tab (ui/MultiSelect,
// ui/SearchField); the rule is lib/svgBuilder/artboardfilter.ts, and the list,
// its header checkbox and its gestures follow it through artboardview.ts.
import { CREATED_SORT_OPTIONS } from "../lib/createdtime";
import { ICON_SORT_OPTIONS, iconCountOptions } from "../lib/iconcount";
import {
  ARTBOARD_EXPORT_OPTIONS, ARTBOARD_ICONS_OPTIONS, ARTBOARD_META_OPTIONS, ARTBOARD_NAME_OPTIONS,
  isFilteringArtboards, type ArtboardFilter, type ArtboardSort,
} from "../lib/svgBuilder/artboardfilter";
import { PROBLEMS_FIRST } from "../lib/statesort";
import CreatedRangeFilter from "../ui/CreatedRangeFilter";
import ProblemsOnlyBox from "../ui/ProblemsOnlyBox";
import { ChangedOnlyBox } from "../ui/OnlyBox";
import MultiSelect from "../ui/MultiSelect";
import SearchField from "../ui/SearchField";
import { listedIconCounts } from "./artboardview";
import type { BuilderApi } from "./useSvgBuilder";

function SortField({ sort, onSort }: { sort: ArtboardSort; onSort: (sort: ArtboardSort) => void }) {
  return <label className="svg-field"><span className="svg-label">Sort</span>
    <select className="svg-input" data-testid="builder-artboard-sort" value={sort} onChange={(e) => onSort(e.target.value as ArtboardSort)}>
      <option value="template">Template order</option>
      <option value={PROBLEMS_FIRST[0]} title="Sheets with an empty cell of a deleted icon, then sheets whose texts did not pass">{PROBLEMS_FIRST[1]}</option>
      {[...ICON_SORT_OPTIONS, ...CREATED_SORT_OPTIONS].map(([v, text]) => <option key={v} value={v}>{text}</option>)}
    </select></label>;
}

/** The boxes beside the Sort: ⚠ Problems only (2026-12-29) and ↻ Changed only (2026-12-30, artboardchanged.ts). */
function OnlyBoxes({ f, set }: { f: ArtboardFilter; set: (patch: Partial<ArtboardFilter>) => void }) {
  return <>
    <ProblemsOnlyBox testid="builder-artboard-problems-only" checked={f.problemsOnly} onChange={(problemsOnly) => set({ problemsOnly })} />
    <ChangedOnlyBox testid="builder-artboard-changed-only" checked={f.changedOnly} onChange={(changedOnly) => set({ changedOnly })}
      title="Show only the artboards whose database note says ↻ Changed · save to DB — known on 🗄 Database only" />
  </>;
}

export default function SvgBuilderArtboardFilters({ b, shown, listed, invalid }: { b: BuilderApi; shown: number; listed: number; invalid: number }) {
  const f = b.artboardFilter;
  const set = (patch: Partial<ArtboardFilter>) => b.actions.setArtboardFilter(patch);
  const filtering = isFilteringArtboards(f);
  return <div className="bld-artboard-filters" data-testid="builder-artboard-filters" role="group" aria-label="Filter the final artboards">
    <MultiSelect label="Metadata" testid="builder-artboard-filter-metadata" value={f.metadata} options={ARTBOARD_META_OPTIONS}
      onChange={(v) => set({ metadata: v as ArtboardFilter["metadata"] })} />
    <MultiSelect label="Exported" testid="builder-artboard-filter-exported" value={f.exported} options={ARTBOARD_EXPORT_OPTIONS}
      onChange={(v) => set({ exported: v as ArtboardFilter["exported"] })} />
    <MultiSelect label="Icons" testid="builder-artboard-filter-icons" value={f.icons} options={ARTBOARD_ICONS_OPTIONS}
      onChange={(v) => set({ icons: v as ArtboardFilter["icons"] })} />
    <MultiSelect label="Number of icons" testid="builder-artboard-filter-iconcount" value={f.iconCount} options={iconCountOptions(listedIconCounts(b), f.iconCount)}
      onChange={(iconCount) => set({ iconCount })} />
    <MultiSelect label="File name" testid="builder-artboard-filter-filename" value={f.fileName} options={ARTBOARD_NAME_OPTIONS}
      onChange={(v) => set({ fileName: v as ArtboardFilter["fileName"] })} />
    <CreatedRangeFilter testid="builder-artboard-created-range" value={f.created} onChange={(created) => set({ created })} />
    <SearchField testid="builder-artboard-search" value={f.search} placeholder="Name, title, id, upload name or tag…"
      onChange={(search) => set({ search })} />
    <SortField sort={f.sort} onSort={(sort) => set({ sort })} />
    <OnlyBoxes f={f} set={set} />
    {invalid > 0 && <button type="button" className="svg-btn bld-artboard-invalid" data-testid="builder-artboard-invalid"
      title="Metadata that did not pass validation — show only these artboards; each row says what is wrong"
      onClick={() => set({ metadata: "invalid" })}>⚠ {invalid} invalid</button>}
    <span className="bld-artboard-filter-count" data-testid="builder-artboard-filter-count">
      {filtering ? `${shown} of ${listed} shown` : `${listed} artboard${listed === 1 ? "" : "s"}`}</span>
    <button type="button" className="svg-btn" data-testid="builder-artboard-clear-filters" disabled={!filtering}
      title="Show every artboard of the selected templates again" onClick={b.actions.clearArtboardFilter}>× Clear filters</button>
  </div>;
}
