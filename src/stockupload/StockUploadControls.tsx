// StockUploadControls.tsx — top controls of the "Upload" tab: Open folder +
// full root path, Rescan, counts, grouped StockFtpPanel, and Find & filter bar.


import StockPackagesImport from "./StockPackagesImport";
import { FolderPathRow, OpenFolderButton } from "../ui/FolderBar";
import RescanButton from "../ui/RescanButton";
import DatabaseRow from "../ui/DatabaseRow";
import { FROM_DATABASE, READ_AGAIN } from "../ui/databasewords";
import { libraryMode, useLibraryMode } from "../state/librarymode";
import StockFtpPanel from "./StockFtpPanel";
import { STOCK_FORMAT_OPTIONS, type StockListFilter, type StockUploadSort } from "./rowlist";
import { stockAuditLine } from "./scan";
import type { StockUploadApi } from "./useStockUpload";
import { PROBLEMS_FIRST } from "../lib/statesort";
import { ICON_SORT_OPTIONS, iconCountOptions } from "../lib/iconcount";
import { CREATED_SORT_OPTIONS } from "../lib/createdtime";
import CreatedRangeFilter from "../ui/CreatedRangeFilter";
import ProblemsOnlyBox from "../ui/ProblemsOnlyBox";
import { ChangedOnlyBox } from "../ui/OnlyBox";
import SearchField from "../ui/SearchField";
import MultiSelect from "../ui/MultiSelect";
import { badgeFilterOptions } from "../upload/UploadRowBadgeFilter";
import { itemIconCount, STOCK_KIND_OPTIONS, stockStyleOptions } from "../lib/stockupload/itemstyle";

export default function StockUploadControls({ g }: { g: StockUploadApi }) {
  return (
    <section className="svg-controls" aria-label="Upload controls">
      <SourceBar g={g} />
      <StockFtpPanel
        presetState={g.presetState}
        ftpOpen={g.model.prefs.ftpOpen}
        bridgeUrl={g.model.prefs.bridgeUrl}
        credSaved={g.model.credSaved}
        testStatus={g.model.testStatus}
        actions={g}
        onToggleOpen={(ftpOpen) => g.setPrefs({ ftpOpen })}
        onBridgeUrl={(bridgeUrl) => g.setPrefs({ bridgeUrl })}
        onDownloadGettyCsv={g.downloadGettyCsv}
      />
      <FilterBar g={g} />
    </section>
  );
}

function SourceBar({ g }: { g: StockUploadApi }) {
  const disc = g.model.discovery;
  const total = g.items.length;
  const root = g.rootRef.current, database = useLibraryMode() === "database"; // no folder is chosen or shown there (2026-12-28)
  return (
    <>
      <div className="svg-toolbar">
        <div className="svg-source">
          {!database && <OpenFolderButton testid="stock-open-folder" onClick={g.chooseRoot} root={root} />}
          {(database || g.model.rootName !== "") && <RescanButton root={g.rootRef.current} busy={g.model.busy} signal={disc} onClick={g.rescan} testid="stock-rescan" label={database ? READ_AGAIN : undefined} />}
          <span className="svg-recursive" data-testid="stock-scope-copy">
            {database ? FROM_DATABASE : "Exported packages only (`export/` + `export.json`)"} · {total} items
          </span>
          {disc !== null && <span className="svg-audit" data-testid="stock-audit">{stockAuditLine(disc, database)}</span>}
          <StockPackagesImport root={g.rootRef.current} items={g.items} />
        </div>
        <div className="svg-summary">
          <span className="svg-chip" data-testid="stock-count-items"><strong>{total}</strong>exported</span>
          <span className="svg-chip approved" data-testid="stock-count-visible"><strong>{g.visible.length}</strong>shown</span>
        </div>
      </div>
      {database ? disc !== null && <DatabaseRow turn={root} items={total} testid="stock-database-row" /> : <FolderPathRow root={root} testid="stock-folder-path" />}
    </>
  );
}

function FilterBar({ g }: { g: StockUploadApi }) {
  return (
    <fieldset className="stock-filter-section" data-testid="stock-filters">
      <legend>Find &amp; filter</legend>
      <div className="stock-filter-grid">
        <SearchAndFormatFilters g={g} />
        <BadgeFilterControl g={g} />
        <SortAndResetControls g={g} />
      </div>
    </fieldset>
  );
}

function SearchAndFormatFilters({ g }: { g: StockUploadApi }) {
  const f = g.model.filter;
  return (
    <>
      <SearchField testid="stock-filter-search" value={f.search} placeholder={libraryMode() === "database" ? "Name, title, tag or status…" : "Name, folder, title, tag or status…"}
        onChange={(search) => g.setFilter({ search })} />
      <MultiSelect label="Format present" testid="stock-filter-format" value={f.format}
        options={STOCK_FORMAT_OPTIONS} onChange={(format) => g.setFilter({ format: format as StockListFilter["format"] })} />
      <MultiSelect label="Type" testid="stock-filter-kind" value={f.kind}
        options={STOCK_KIND_OPTIONS} onChange={(kind) => g.setFilter({ kind: kind as StockListFilter["kind"] })} />
      <MultiSelect label="Styles" testid="stock-filter-style" value={f.style}
        options={stockStyleOptions(g.items, f.style)} onChange={(style) => g.setFilter({ style })} />
      <MultiSelect label="Number of icons" testid="stock-filter-iconcount" value={f.iconCount}
        options={iconCountOptions(g.items.map(itemIconCount), f.iconCount)} onChange={(iconCount) => g.setFilter({ iconCount })} />
      <CreatedRangeFilter testid="stock-created-range" value={f.created} onChange={(created) => g.setFilter({ created })} />
    </>
  );
}

function BadgeFilterControl({ g }: { g: StockUploadApi }) {
  return (
    <>
      <MultiSelect label="Badge" testid="stock-filter-badge" value={g.model.filter.badge}
        options={badgeFilterOptions(g.rowBadges.catalog)} onChange={(badge) => g.setFilter({ badge })} />
      <button type="button" className="svg-btn" data-testid="stock-rowbadges-open" onClick={g.openRowBadges}>
        Badges…
      </button>
    </>
  );
}

function SortAndResetControls({ g }: { g: StockUploadApi }) {
  return (
    <>
      <label className="svg-field">
        <span className="svg-label">Sort</span>
        <select className="svg-input" data-testid="stock-sort" value={g.model.sort}
          onChange={(e) => g.setSort(e.target.value as StockUploadSort)}>
          <option value="path">{libraryMode() === "database" ? "Default order" : "Folder / path"}</option>
          <option value="name">Item name</option>
          <option value="selected">Selected first</option>
          <option value={PROBLEMS_FIRST[0]} title="Rows with a warning on top: an empty cell or a declined icon, a missing file, no texts, not renamed, older files, declined by a stock, a second attempt">{PROBLEMS_FIRST[1]}</option>
          {[...ICON_SORT_OPTIONS, ...CREATED_SORT_OPTIONS].map(([v, text]) => <option key={v} value={v}>{text}</option>)}
        </select>
      </label>
      <ProblemsOnlyBox testid="stock-problems-only" checked={g.model.filter.problemsOnly} onChange={(problemsOnly) => g.setFilter({ problemsOnly })} />
      <ChangedOnlyBox testid="stock-changed-only" checked={g.model.filter.changedOnly} onChange={(changedOnly) => g.setFilter({ changedOnly })}
        title="Show only the packages whose icon was changed after their files were saved to the database (↻ The icon was changed) — known on 🗄 Database only" />
      <button type="button" className="svg-btn" data-testid="stock-clear-filters" onClick={g.clearFilters}>
        Reset filters
      </button>
    </>
  );
}
