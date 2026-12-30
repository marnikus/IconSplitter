// StockFactoryDialog.tsx — the 🏭 Factory window of the Upload tab (2026-12-22,
// docs/current/sor/stock-upload-factory.md; user: "popup win where the user
// define this factory lines and save it with name… editable… for each stock
// separately"). A stock picker, that stock's factories (StockFactoryCard) and,
// while one is made or changed, its editor (StockFactoryEditor). Nothing here
// uploads: ▶ Run hands the shown plan to factoryrun.ts. The window also says
// where the factories are kept: in the library database (state/dbstate.ts).

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { syncLibraryStore } from "../library/docsync";
import { currentDatabase } from "../state/dbstate";
import type { StockFtpPreset } from "../lib/stockupload/types";
import { useHistoryActions } from "../state/HistoryProvider";
import { removeUploadFactory, saveUploadFactory } from "./factoryactions";
import { leftOutOf } from "./creativeopen";
import { stockPool, type StockPool } from "./factorydraw";
import { copyFactory, draftProblem, factoriesOf, newFactory, type FactoryState, type UploadFactory } from "./factorymodel";
import { getStockFactories, loadStockFactories, STOCK_FACTORIES_KEY, subscribeStockFactories } from "./factorystore";
import { firstFor } from "./secondtrymarks";
import StockFactoryCard from "./StockFactoryCard";
import StockFactoryEditor from "./StockFactoryEditor";
import type { StockUploadApi } from "./useStockUpload";

interface Note { text: string; err: boolean; undo?: true }

/** The stock the window opens on: the first ticked one in the bar, else the panel's. */
function firstStock(g: StockUploadApi): string {
  return g.presetState.presets.find((p) => g.presetState.checkedTargets.includes(p.id))?.id ?? g.presetState.activePresetId;
}

/** Asks the database for its copy when the window opens and after every change; the line under the list says the result. */
function useDatabaseCopy(state: FactoryState): { text: string; err: boolean } | null {
  const [where, setWhere] = useState<{ text: string; err: boolean } | null>(null);
  useEffect(() => { loadStockFactories(); }, []);
  useEffect(() => {
    let alive = true;
    void syncLibraryStore(STOCK_FACTORIES_KEY).then((got) => {
      if (!alive) return;
      setWhere(got.ok ? { text: `${currentDatabase() === null ? "In this browser and in" : "Saved in"} the database${got.value.path === "" ? "" : ` (${got.value.path})`}`, err: false }
        : { text: currentDatabase() === null ? `In this browser only — not in the database: ${got.reason}` : `Not saved in the database yet: ${got.reason}`, err: true });
    });
    return () => { alive = false; };
  }, [state]);
  return where;
}

const stockName = (g: StockUploadApi, id: string): string => g.presetState.presets.find((p) => p.id === id)?.name ?? id;

/** A copy for the same stock is opened to be named; one for another stock is kept at once. */
function copyActions({ state, open, keepAt }: { state: FactoryState; open: (copy: UploadFactory, text: string) => void; keepAt: (copy: UploadFactory) => void }) {
  return {
    duplicate: (factory: UploadFactory) => open(copyFactory(factory, factory.stockId, state), `Copy of “${factory.name}” — give it its own name and press Save.`),
    copyTo: (factory: UploadFactory, to: string) => keepAt(copyFactory(factory, to, state)),
  };
}

/** The window's state and what its buttons do. */
function useFactories(g: StockUploadApi) {
  const state = useSyncExternalStore(subscribeStockFactories, getStockFactories);
  const hist = useHistoryActions();
  const [stockId, setStockId] = useState(() => firstStock(g));
  const [draft, setDraft] = useState<UploadFactory | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const keep = (factory: UploadFactory, done: string) => {
    const lost = saveUploadFactory(factory, hist);
    setNote({ text: lost === null ? done : `${done} — but ${lost}`, err: lost !== null });
  };
  return {
    state, stockId, draft, note, setDraft,
    pickStock: (id: string) => { setStockId(id); setNote(null); },
    edit: (factory: UploadFactory | null) => { setDraft(factory); setNote(null); },
    save: () => {
      if (draft === null) return;
      const problem = draftProblem(draft, state);
      if (problem !== null) { setNote({ text: problem, err: true }); return; }
      keep(draft, `Saved “${draft.name.trim()}” for ${stockName(g, draft.stockId)}.`);
      setDraft(null);
    },
    ...copyActions({
      state,
      open: (copy, text) => { setDraft(copy); setNote({ text, err: false }); },
      keepAt: (copy) => { keep(copy, `Copied to ${stockName(g, copy.stockId)} as “${copy.name}”.`); setStockId(copy.stockId); },
    }),
    remove: (factory: UploadFactory) => { removeUploadFactory(factory, hist); setNote({ text: `Removed “${factory.name}”.`, err: false, undo: true }); },
    undo: () => { hist.undo(); setNote(null); },
  };
}
export type FactoriesApi = ReturnType<typeof useFactories>;

/** What the chosen stock can still take, worked out once for all its factories. */
function usePool(g: StockUploadApi, stock: StockFtpPreset | undefined): StockPool | null {
  const { items, presetState, rowBadges } = g, combine = g.model.prefs.combineTitleDescription;
  return useMemo(() => (stock === undefined ? null : stockPool(stock, { items, presetState, rowBadges, combine, first: firstFor(stock.id), leaveOut: leftOutOf(stock.id) })), [stock, items, presetState, rowBadges, combine]);
}

function StockPicker({ g, api }: { g: StockUploadApi; api: FactoriesApi }) {
  const count = (id: string) => factoriesOf(api.state, id).length;
  const known = new Set(g.presetState.presets.map((p) => p.id));
  const orphans = [...new Set(api.state.factories.map((f) => f.stockId).filter((id) => !known.has(id)))];
  return (
    <div className="stock-history-picker">
      <label htmlFor="stock-factory-stock">Stock</label>
      <select id="stock-factory-stock" className="svg-input" data-testid="stock-factory-stock" value={api.stockId}
        disabled={api.draft !== null} onChange={(e) => api.pickStock(e.target.value)}>
        {g.presetState.presets.map((p) => <option key={p.id} value={p.id}>{p.name}{count(p.id) > 0 ? ` (${count(p.id)})` : ""}</option>)}
        {orphans.map((id) => <option key={id} value={id}>{id} — removed stock ({count(id)})</option>)}
      </select>
      {api.draft === null && known.has(api.stockId) && (
        <button type="button" className="svg-btn" data-testid="stock-factory-new" onClick={() => api.edit(newFactory(api.stockId))}>＋ New factory</button>
      )}
    </div>
  );
}

function FactoryNote({ api }: { api: FactoriesApi }) {
  if (api.note === null) return null;
  return (
    <p className={`stock-factory-note${api.note.err ? " is-error" : ""}`} role="status" data-testid="stock-factory-note">
      {api.note.text}
      {api.note.undo === true && <button type="button" className="svg-btn tiny" data-testid="stock-factory-undo" onClick={api.undo}>↶ Undo</button>}
    </p>
  );
}

function FactoryList({ g, api, pool }: { g: StockUploadApi; api: FactoriesApi; pool: StockPool | null }) {
  const factories = factoriesOf(api.state, api.stockId);
  if (factories.length === 0) {
    return (
      <p className="svg-empty" data-testid="stock-factory-empty">
        No factory for {pool?.stock.name ?? "this stock"} yet. A factory is your chain of uploads: each line says which icons — type, style, badge — and how many
        to draw at random from those not on this stock yet. ▶ Run then sends all lines, one after another.
      </p>
    );
  }
  return (
    <>
      <ol className="stock-factory-list">
        {factories.map((f) => <StockFactoryCard key={f.id} g={g} api={api} factory={f} pool={pool} />)}
      </ol>
      <p className="svg-note">Lines go one after another. File formats come from Stocks preset; Random batches works inside each line; Limit does not apply here.</p>
    </>
  );
}

export default function StockFactoryDialog({ g }: { g: StockUploadApi }) {
  const api = useFactories(g);
  const where = useDatabaseCopy(api.state);
  const pool = usePool(g, g.presetState.presets.find((p) => p.id === api.stockId));
  const leave = useCallback(() => { if (api.draft === null) g.closeDialog(); }, [api.draft, g]); // a draft is left only by Save or Back
  return (
    <div className="svg-backdrop" data-testid="stock-factory-backdrop" onClick={leave}>
      <section className="svg-modal wide stock-factory-modal" role="dialog" aria-modal="true" aria-labelledby="stock-factory-title"
        data-testid="stock-factory-dialog" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Escape") leave(); }}>
        <header className="svg-modal-head">
          <h2 id="stock-factory-title">🏭 Upload factory</h2>
          {api.draft === null && <button type="button" className="svg-btn tiny" data-testid="stock-factory-close" onClick={g.closeDialog}>Close</button>}
        </header>
        <StockPicker g={g} api={api} />
        <div className="svg-modal-body">
          <FactoryNote api={api} />
          {api.draft !== null && pool !== null ? <StockFactoryEditor g={g} api={api} draft={api.draft} pool={pool} /> : <FactoryList g={g} api={api} pool={pool} />}
          {where !== null && <p className={`stock-factory-saved${where.err ? " is-error" : ""}`} data-testid="stock-factory-saved">{where.text}</p>}
        </div>
      </section>
    </div>
  );
}
