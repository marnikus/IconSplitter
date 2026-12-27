// StockFactoryEditor.tsx — the lines of one upload factory while it is made or
// changed: the same filters as the list's Find & filter bar, and how many icons
// to draw at random. Every change shows at once what each line could send now.
// Lines are dragged by their handle (factorylinedrag.ts) or moved with ↑ ↓.

import { useEffect, useMemo, useRef, type MouseEvent } from "react";
import { iconCountOptions } from "../lib/iconcount";
import type { Multi } from "../lib/multifilter";
import { itemIconCount, STOCK_KIND_OPTIONS, stockStyleOptions } from "../lib/stockupload/itemstyle";
import DraftNumberInput from "../ui/DraftNumberInput";
import MultiSelect from "../ui/MultiSelect";
import { badgeFilterOptions } from "../upload/UploadRowBadgeFilter";
import { planFactory, type LinePlan, type StockPool } from "./factorydraw";
import { movedLine, useLineDrag, type LineDrag } from "./factorylinedrag";
import { FACTORY_NAME_MAX, newFactoryLine, parseLineCount, withLineTwice, type FactoryLine, type UploadFactory } from "./factorymodel";
import { STOCK_FORMAT_OPTIONS, type StockListFilter } from "./rowlist";
import { LineReady } from "./StockFactoryCard";
import type { FactoriesApi } from "./StockFactoryDialog";
import type { StockUploadApi } from "./useStockUpload";

type LinesChange = (lines: FactoryLine[]) => void;

/** The window scrolls, so a menu opened on the last line would be cut off at its edge: bring the whole menu into view. */
function showWholeMenu(e: MouseEvent<HTMLElement>): void {
  const menu = (e.target as HTMLElement).closest(".multi-select")?.querySelector(".multi-select-menu");
  if (menu) requestAnimationFrame(() => menu.scrollIntoView({ block: "nearest" }));
}

/** The filters of one line: the list's own, except that "not on this stock yet" is always on. */
function LineFilters({ g, k, line, onFilter }: { g: StockUploadApi; k: number; line: FactoryLine; onFilter: (patch: Partial<StockListFilter>) => void }) {
  const f = line.filter;
  const pick = (key: "kind" | "style" | "iconCount" | "badge" | "format") => (value: Multi<string>) => onFilter({ [key]: value } as Partial<StockListFilter>);
  return (
    <>
      <MultiSelect label="Type" testid={`factory-line-${k}-kind`} value={f.kind} options={STOCK_KIND_OPTIONS} onChange={pick("kind")} />
      <MultiSelect label="Styles" testid={`factory-line-${k}-style`} value={f.style} options={stockStyleOptions(g.items, f.style)} onChange={pick("style")} />
      <MultiSelect label="Number of icons" testid={`factory-line-${k}-iconcount`} value={f.iconCount} options={iconCountOptions(g.items.map(itemIconCount), f.iconCount)} onChange={pick("iconCount")} />
      <MultiSelect label="Badge" testid={`factory-line-${k}-badge`} value={f.badge} options={badgeFilterOptions(g.rowBadges.catalog)} onChange={pick("badge")} />
      <MultiSelect label="Format present" testid={`factory-line-${k}-format`} value={f.format} options={STOCK_FORMAT_OPTIONS} onChange={pick("format")} />
      <label className="svg-field"><span className="svg-label">Search</span>
        <input className="svg-input" type="search" data-testid={`factory-line-${k}-search`} value={f.search} placeholder="Any" onChange={(e) => onFilter({ search: e.target.value })} /></label>
    </>
  );
}

function LineOrder({ k, lines, onLines }: { k: number; lines: readonly FactoryLine[]; onLines: LinesChange }) {
  return (
    <span className="stock-factory-order">
      <button type="button" className="svg-btn tiny" data-testid={`factory-line-${k}-up`} aria-label={`Move line ${k + 1} up`} disabled={k === 0} onClick={() => onLines(movedLine(lines, k, k - 1))}>↑</button>
      <button type="button" className="svg-btn tiny" data-testid={`factory-line-${k}-down`} aria-label={`Move line ${k + 1} down`} disabled={k === lines.length - 1} onClick={() => onLines(movedLine(lines, k, k + 1))}>↓</button>
      <button type="button" className="svg-btn tiny" data-testid={`factory-line-${k}-duplicate`} aria-label={`Duplicate line ${k + 1}`} title="Duplicate this line" onClick={() => onLines(withLineTwice(lines, k))}>⧉</button>
      <button type="button" className="svg-btn tiny" data-testid={`factory-line-${k}-remove`} aria-label={`Remove line ${k + 1}`} onClick={() => onLines(lines.filter((_l, i) => i !== k))}>✕</button>
    </span>
  );
}

interface LineEditorProps { g: StockUploadApi; k: number; lines: readonly FactoryLine[]; preview: LinePlan; drag: LineDrag; onLines: LinesChange }

function LineEditor({ g, k, lines, preview, drag, onLines }: LineEditorProps) {
  const line = lines[k];
  const change = (patch: Partial<FactoryLine>) => onLines(lines.map((l, i) => (i === k ? { ...l, ...patch } : l)));
  return (
    <li className={`stock-factory-edit-line${drag.classOf(k)}`} data-testid={`factory-line-${k}`}>
      <div className="stock-factory-edit-head">
        <span className="stock-factory-grip" data-testid={`factory-line-${k}-drag`} title="Drag this line to another place" aria-hidden="true" {...drag.handle(k)}>⠿ <strong>Line {k + 1}</strong></span>
        <LineReady line={preview} testid={`factory-line-${k}-ready`} /><LineOrder k={k} lines={lines} onLines={onLines} />
      </div>
      <div className="stock-factory-edit-grid">
        <LineFilters g={g} k={k} line={line} onFilter={(patch) => change({ filter: { ...line.filter, ...patch } })} />
        <label className="svg-field"><span className="svg-label">Random icons</span>
          <DraftNumberInput value={line.count === 0 ? null : line.count} onCommit={(n) => change({ count: parseLineCount(n) })}
            testid={`factory-line-${k}-count`} label={`Line ${k + 1}: how many icons to draw at random`} min={1} max={100_000} step={1} /></label>
      </div>
    </li>
  );
}

function EditorFoot({ g, api, lines, onLines }: { g: StockUploadApi; api: FactoriesApi; lines: readonly FactoryLine[]; onLines: LinesChange }) {
  return (
    <footer className="stock-factory-foot">
      <button type="button" className="svg-btn" data-testid="stock-factory-add-line" onClick={() => onLines([...lines, newFactoryLine()])}>＋ Add line</button>
      <button type="button" className="svg-btn" data-testid="stock-factory-add-current" onClick={() => onLines([...lines, newFactoryLine(g.model.filter)])}
        title="A line with what Find & filter on the Upload tab is set to now">＋ Add line from current filters</button>
      <span className="stock-factory-gap" />
      <button type="button" className="svg-btn" data-testid="stock-factory-back" onClick={() => api.edit(null)}>← Back without saving</button>
      <button type="button" className="svg-btn primary" data-testid="stock-factory-save" onClick={api.save}>💾 Save</button>
    </footer>
  );
}

/** A factory that is not saved yet is named first; a copy's suggested name is marked, so typing replaces it. */
function useNameFirst(unsaved: boolean) {
  const name = useRef<HTMLInputElement>(null);
  useEffect(() => { if (unsaved) { name.current?.focus(); name.current?.select(); } }, [unsaved]);
  return name;
}

export default function StockFactoryEditor({ g, api, draft, pool }: { g: StockUploadApi; api: FactoriesApi; draft: UploadFactory; pool: StockPool }) {
  const { lines } = draft;
  const plan = useMemo(() => planFactory({ lines }, pool), [lines, pool]);
  const onLines: LinesChange = (next) => api.setDraft({ ...draft, lines: next });
  const drag = useLineDrag(lines, onLines);
  const name = useNameFirst(!api.state.factories.some((f) => f.id === draft.id));
  return (
    <div data-testid="stock-factory-editor">
      <label className="svg-field"><span className="svg-label">Name</span>
        <input ref={name} className="svg-input" data-testid="stock-factory-name" value={draft.name} maxLength={FACTORY_NAME_MAX} placeholder={`e.g. ${pool.stock.name} daily`}
          onChange={(e) => api.setDraft({ ...draft, name: e.target.value })} /></label>
      <p className="svg-note" data-testid="stock-factory-rule">✓ Every line takes only icons that are <b>not on {pool.stock.name} yet</b>. Lines run from top to bottom; no icon is sent twice.</p>
      <ol className="stock-factory-edit-lines" onClick={showWholeMenu} {...drag.list}>
        {lines.map((line, k) => <LineEditor key={line.id} g={g} k={k} lines={lines} preview={plan.lines[k]} drag={drag} onLines={onLines} />)}
      </ol>
      <EditorFoot g={g} api={api} lines={lines} onLines={onLines} />
    </div>
  );
}
