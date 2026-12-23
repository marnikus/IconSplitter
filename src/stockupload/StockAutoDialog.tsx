// StockAutoDialog.tsx — the window of ⏱ Auto upload (2026-12-23, docs/current/sor/
// stock-upload-auto.md): when to look, when to upload what, when to submit, and what
// would go now. It IS the confirmation (RULE 20) for every upload and submit that
// follows, so it shows the answers and Adobe's statements too. It lies on the page
// itself: its line is on top of every tab, so it opens over whatever tab is shown.
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { setAppState } from "../state/appstore";
import { AdobeAnswers, AdobeTerms, useAdobeAnswers } from "./StockAdobeAnswers";
import { MAX_BELOW, MAX_TIMES, parseHours, parseWhole, turnedOn, withSettings, type AutoSettings } from "./automodel";
import { adobeFactories, useAutoForecast } from "./autoplan";
import { getAuto, setAuto } from "./autostore";
import { icons } from "./autowords";
import { files } from "./adobewords";
import { getStockFactories, subscribeStockFactories } from "./factorystore";
import type { StockUploadApi } from "./useStockUpload";

type Draft = Record<"every" | "below" | "times" | "wait", string>;
const draftOf = (s: AutoSettings): Draft => ({ every: String(s.everyH), below: String(s.below), times: String(s.times), wait: String(s.waitH) });

/** The typed settings, or what is wrong with them. */
function settingsOf(draft: Draft, factoryId: string): AutoSettings | string {
  const everyH = parseHours(draft.every), waitH = parseHours(draft.wait), below = parseWhole(draft.below, MAX_BELOW), times = parseWhole(draft.times, MAX_TIMES);
  if (factoryId === "") return "Make a factory for Adobe Stock first (🏭 Factory).";
  if (everyH === null || waitH === null) return "Write the hours, 0.25 (15 minutes) to 168.";
  if (below === null) return `Write how many files should be in review, 1 to ${MAX_BELOW}.`;
  if (times === null) return `Write how many times to run the factory, 1 to ${MAX_TIMES}.`;
  return { factoryId, everyH, waitH, below, times };
}

function useAutoWindow(g: StockUploadApi) {
  const factories = adobeFactories(useSyncExternalStore(subscribeStockFactories, getStockFactories).factories);
  const [draft, setDraft] = useState(() => draftOf(getAuto().settings));
  const [picked, setPicked] = useState(() => getAuto().settings.factoryId);
  const factoryId = (factories.find((f) => f.id === picked) ?? factories[0])?.id ?? "";
  const settings = settingsOf(draft, factoryId);
  const on = getAuto().state.since > 0;
  const start = () => {
    if (typeof settings === "string") return;
    setAuto(on ? withSettings(getAuto(), settings, Date.now()) : { settings, state: turnedOn(Date.now()) });
    g.closeDialog();
  };
  return { factories, factoryId, setPicked, draft, edit: (patch: Partial<Draft>) => setDraft({ ...draft, ...patch }), why: typeof settings === "string" ? settings : null, on, start };
}
type AutoWindow = ReturnType<typeof useAutoWindow>;

function NumberField({ w, name, step, children }: { w: AutoWindow; name: keyof Draft; step: number; children: ReactNode }) {
  return (
    <label className="stock-auto-field">
      {children}
      <input type="number" min={step} step={step} className="svg-input" data-testid={`stock-auto-${name}`} aria-label={name} value={w.draft[name]} onChange={(e) => w.edit({ [name]: e.target.value })} />
    </label>
  );
}

function Rules({ w }: { w: AutoWindow }) {
  return (
    <ol className="stock-auto-rules">
      <li><NumberField w={w} name="every" step={0.25}>Look at Adobe’s tab <b>In review</b> every</NumberField> hours.</li>
      <li>
        <NumberField w={w} name="below" step={1}>When fewer than</NumberField> files are there, run the factory{" "}
        <select className="svg-input stock-auto-factory" data-testid="stock-auto-factory" aria-label="Factory" value={w.factoryId} onChange={(e) => w.setPicked(e.target.value)}>
          {w.factories.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>{" "}
        <NumberField w={w} name="times" step={1}>{null}</NumberField> time(s).
      </li>
      <li><NumberField w={w} name="wait" step={0.25}>After</NumberField> hours look at tab <b>New</b>. When the uploaded files are there, submit <b>all</b> files in it.</li>
      <li>Then look at <b>In review</b> again as before.</li>
    </ol>
  );
}

function Forecast({ g, w }: { g: StockUploadApi; w: AutoWindow }) {
  const forecast = useAutoForecast(g, w.factoryId, w.factoryId === "" ? null : parseWhole(w.draft.times, MAX_TIMES));
  if (forecast === null) return null;
  const text = forecast.problem !== null ? `Nothing can be uploaded now: ${forecast.problem}` : `One upload would now add ${files(forecast.files)} (${icons(forecast.icons)}), drawn at random by the factory.`;
  return <p className={forecast.problem !== null ? "svg-warning" : "stock-auto-forecast"} data-testid="stock-auto-forecast">{text}</p>;
}

export default function StockAutoDialog({ g }: { g: StockUploadApi }) {
  const w = useAutoWindow(g);
  const answers = useAdobeAnswers();
  const factories = () => { setAppState({ tab: "stockUpload" }); g.openFactories(); }; // that window belongs to the Upload tab
  return createPortal(
    <div className="svg-backdrop stock-adobe-result-layer" data-testid="stock-auto-backdrop" onClick={g.closeDialog}>
      <section className="svg-modal wide" role="dialog" aria-modal="true" aria-labelledby="stock-auto-title" data-testid="stock-auto-dialog"
        onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Escape") g.closeDialog(); }}>
        <header className="svg-modal-head">
          <h2 id="stock-auto-title">⏱ Auto upload to Adobe Stock</h2>
          <button type="button" className="svg-btn tiny" data-testid="stock-auto-close" onClick={g.closeDialog}>Close</button>
        </header>
        <div className="svg-modal-body stock-adobe-body">
          <Rules w={w} />
          <Forecast g={g} w={w} />
          <p className="svg-note">Keep this page and the helper running; other tabs of the app may be used. Adobe’s sign-in and its “are you a human” question still need you: the bar at the top says so, and nothing is sent until then. After 3 failures in a row it turns itself off.</p>
          <AdobeAnswers {...answers} />
          <AdobeTerms intro="Turned on, it uploads and submits again and again without asking. You confirm, for all these files and in your own name, what Adobe’s window asks:" />
        </div>
        <footer className="svg-modal-foot stock-adobe-foot">
          {w.why !== null && <span className="svg-note" data-testid="stock-auto-why">{w.why}</span>}
          <button type="button" className="svg-btn" data-testid="stock-auto-factories" onClick={factories}>🏭 Factory…</button>
          <button type="button" className="svg-btn primary" data-testid="stock-auto-start" disabled={w.why !== null} onClick={w.start}>{w.on ? "Save" : "▶ Turn on"}</button>
        </footer>
      </section>
    </div>, document.body);
}
