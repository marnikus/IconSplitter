// StockAutoDialog.tsx — the window of ⏱ Auto upload (2026-12-23, docs/current/sor/
// stock-upload-auto.md): on top a checkbox per stock that turns it on or off, and under
// them the settings of the stock that was clicked (user, 2026-12-24). It IS the
// confirmation (RULE 20) for every upload and submit that follows, so nothing changes
// before Save. It lies on the page itself: its line is on top of every tab, so it opens
// over whatever tab is shown.
import { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { setAppState } from "../state/appstore";
import { draftOf, savedDoc, settingsOf, type AutoDraft } from "./autodraft";
import { openFolder } from "./autodriver";
import { AUTO_STOCKS, autoSiteOf, isOn, type AutoStockId } from "./automodel";
import { factoriesOf } from "./autoplan";
import { useCreativeSettings } from "./creativesettings";
import { autoDocs, autoUploadIsOn, getAuto, setAuto } from "./autostore";
import { getStockFactories, subscribeStockFactories } from "./factorystore";
import StockAutoSettings from "./StockAutoSettings";
import type { StockUploadApi } from "./useStockUpload";

type Drafts = Record<AutoStockId, AutoDraft>;

/** Whose settings are shown first when nobody said: the stock that is on. */
const firstShown = (): AutoStockId => autoDocs().find(isOn)?.stock ?? AUTO_STOCKS[0];

function useAutoWindow(g: StockUploadApi, wanted: AutoStockId | undefined) {
  const all = useSyncExternalStore(subscribeStockFactories, getStockFactories).factories, open = openFolder(g);
  const [shown, show] = useState(() => wanted ?? firstShown());
  const [drafts, setDrafts] = useState(() => Object.fromEntries(autoDocs().map((doc) => [doc.stock, draftOf(doc, open)])) as Drafts);
  const edit = (stock: AutoStockId, patch: Partial<AutoDraft>) => setDrafts((now) => ({ ...now, [stock]: { ...now[stock], ...patch } }));
  const settings = (stock: AutoStockId) => settingsOf(stock, drafts[stock], factoriesOf(all, stock));
  const running = autoUploadIsOn(), ticked = AUTO_STOCKS.filter((stock) => drafts[stock].on);
  const noAnswer = useCreativeSettings().ai === null && drafts["creative-market"].on ? "Creative Market: answer “Generative AI used?” first." : null;
  const wrong = ticked.map(settings).find((got) => typeof got === "string") ?? noAnswer;
  const why = ticked.length === 0 && !running ? "Tick a stock on top to turn it on." : wrong;
  const save = () => {
    if (why !== null) return;
    for (const stock of AUTO_STOCKS) setAuto(savedDoc(getAuto(stock), drafts[stock], settings(stock), Date.now()));
    g.closeDialog();
  };
  return { shown, show, draft: drafts[shown], drafts, edit, factories: factoriesOf(all, shown), open, running, why, save };
}
type AutoWindow = ReturnType<typeof useAutoWindow>;

/** One checkbox per stock; a click on the name shows its settings, ticking the box does too. */
function Stocks({ w }: { w: AutoWindow }) {
  return (
    <div className="stock-auto-stocks" role="group" aria-label="Stocks" data-testid="stock-auto-stocks">
      {AUTO_STOCKS.map((stock) => {
        const { name } = autoSiteOf(stock);
        return (
          <div key={stock} className={`stock-auto-stock${w.shown === stock ? " is-shown" : ""}`}>
            <input type="checkbox" data-testid={`stock-auto-use-${stock}`} aria-label={`Auto upload to ${name}`} checked={w.drafts[stock].on}
              onChange={(e) => { w.edit(stock, { on: e.target.checked }); w.show(stock); }} />
            <button type="button" aria-pressed={w.shown === stock} data-testid={`stock-auto-show-${stock}`} title={`Settings for ${name}`} onClick={() => w.show(stock)}>{name}</button>
          </div>
        );
      })}
    </div>
  );
}

export default function StockAutoDialog({ g, stock }: { g: StockUploadApi; stock?: AutoStockId }) {
  const w = useAutoWindow(g, stock);
  const factories = () => { setAppState({ tab: "stockUpload" }); g.openFactories(); }; // that window belongs to the Upload tab
  return createPortal(
    <div className="svg-backdrop stock-adobe-result-layer" data-testid="stock-auto-backdrop" onClick={g.closeDialog}>
      <section className="svg-modal wide" role="dialog" aria-modal="true" aria-labelledby="stock-auto-title" data-testid="stock-auto-dialog"
        onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Escape") g.closeDialog(); }}>
        <header className="svg-modal-head">
          <h2 id="stock-auto-title">⏱ Auto upload</h2>
          <button type="button" className="svg-btn tiny" data-testid="stock-auto-close" onClick={g.closeDialog}>Close</button>
        </header>
        <div className="svg-modal-body stock-adobe-body">
          <Stocks w={w} />
          <StockAutoSettings key={w.shown} g={g} doc={getAuto(w.shown)} draft={w.draft} factories={w.factories} open={w.open} edit={(patch) => w.edit(w.shown, patch)} />
        </div>
        <footer className="svg-modal-foot stock-adobe-foot">
          {w.why !== null && <span className="svg-note" data-testid="stock-auto-why">{w.why}</span>}
          <button type="button" className="svg-btn" data-testid="stock-auto-factories" onClick={factories}>🏭 Factory…</button>
          <button type="button" className="svg-btn primary" data-testid="stock-auto-start" disabled={w.why !== null} onClick={w.save}>{w.running ? "Save" : "▶ Turn on"}</button>
        </footer>
      </section>
    </div>, document.body);
}
