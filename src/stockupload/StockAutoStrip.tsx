// StockAutoStrip.tsx — the lines of ⏱ Auto upload: on or off, the clock to the next
// step, what may be added then, and what happened last. A stock that is on has its line
// pinned on top of the app, there on every tab (user, 2026-12-23); with none on, one line
// stands in the Upload tab.
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { autoWorking, openFolder } from "./autodriver";
import { autoSiteOf, folderAway, isOn, outsideTimes, turnedOff, type AutoDoc, type AutoStockId } from "./automodel";
import { useAutoForecast } from "./autoplan";
import { autoDocs, getAuto, setAutoState, subscribeAuto } from "./autostore";
import { autoLine, type AutoHold } from "./autowords";
import type { StockUploadApi } from "./useStockUpload";

/** The time of this drawing; draws again every second. */
function useNow(): number {
  const [, again] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => again((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  return Date.now();
}

function holdOf(g: StockUploadApi, doc: AutoDoc): AutoHold {
  if (folderAway(doc, openFolder(g))) return "folder";
  const at = autoWorking();
  return at !== null && at !== doc.stock ? "turn" : null;
}

function Running({ g, doc, mine }: { g: StockUploadApi; doc: AutoDoc; mine: boolean }) {
  const now = useNow();
  const forecast = useAutoForecast(g, { stock: doc.stock, ...doc.settings });
  const line = autoLine(doc, forecast, now, holdOf(g, doc));
  return (
    <span className="stock-auto-line" data-testid="stock-auto-line">
      {line.what}{line.clock !== "" && <> in <b className="stock-auto-clock" data-testid="stock-auto-clock">{line.clock}</b></>}
      {line.then !== "" && ` · ${line.then}`}
      {!mine && " · another open window of the app does it"}
    </span>
  );
}

/** The place on top of the app. When the page starts with it on, that place is there only after the first drawing. */
function useTopMount(): HTMLElement | null {
  const [mount, setMount] = useState(() => document.getElementById("stock-auto-mount"));
  useLayoutEffect(() => setMount(document.getElementById("stock-auto-mount")), []);
  return mount;
}

/** On top: every stock that is on — and one that turned itself off after failures, until the user closes its line. */
function useOnTop(docs: readonly AutoDoc[]) {
  const [closed, setClosed] = useState<readonly AutoStockId[]>(() => docs.filter((doc) => !isOn(doc)).map((doc) => doc.stock));
  const still = closed.filter((stock) => !docs.some((doc) => doc.stock === stock && isOn(doc)));
  if (still.length !== closed.length) setClosed(still);
  const onTop = docs.filter((doc) => isOn(doc) || (!closed.includes(doc.stock) && doc.state.last?.err === true));
  return { onTop, close: (stock: AutoStockId) => setClosed((now) => [...now, stock]) };
}

const TurnOn = ({ g, stock }: { g: StockUploadApi; stock?: AutoStockId }) => (
  <button type="button" className="svg-btn" data-testid="stock-auto-open" onClick={() => g.openAuto(stock)}>▶ Turn on…</button>
);

function Actions({ g, doc, close }: { g: StockUploadApi; doc: AutoDoc; close: () => void }) {
  const { stock } = doc, outside = outsideTimes(doc, useNow());
  if (!isOn(doc)) return (
    <>
      <TurnOn g={g} stock={stock} />
      <button type="button" className="svg-btn" data-testid="stock-auto-hide" aria-label="Close" title="Close; its settings still say it" onClick={close}>✕</button>
    </>
  );
  return (
    <>
      <button type="button" className="svg-btn tiny" data-testid="stock-auto-now" disabled={outside}
        title={outside ? "Not now: its times are set in ⚙ Settings" : "Do the next step now, without waiting for the clock"}
        onClick={() => setAutoState(stock, { ...getAuto(stock).state, nextAt: Date.now() })}>Do it now</button>
      <button type="button" className="svg-btn tiny" data-testid="stock-auto-open" onClick={() => g.openAuto(stock)}>⚙ Settings</button>
      <button type="button" className="svg-btn tiny danger" data-testid="stock-auto-stop" title="Nothing more is started; what runs now ends by itself, or press Cancel in its bar"
        onClick={() => { close(); setAutoState(stock, turnedOff(Date.now(), "Turned off")); }}>■ Turn off</button>
    </>
  );
}

function Last({ doc: { stock, state }, named = false }: { doc: AutoDoc; named?: boolean }) {
  if (state.last === null) return null;
  return (
    <small className={`stock-auto-last${state.last.err ? " is-error" : ""}`} role="status" title={state.last.text} data-testid="stock-auto-last">
      {named && `${autoSiteOf(stock).name}. `}Last, {new Date(state.last.at).toLocaleString()}: {state.last.text}
    </small>
  );
}

/** One stock's line on top. */
function StockLine({ g, doc, mine, close }: { g: StockUploadApi; doc: AutoDoc; mine: boolean; close: () => void }) {
  const on = isOn(doc), { name } = autoSiteOf(doc.stock);
  return (
    <section className={`stock-auto is-pinned${on ? " is-on" : ""}`} aria-label={`Auto upload to ${name}`} data-testid="stock-auto" data-stock={doc.stock}>
      <strong>⏱ Auto upload · {name}</strong>
      <span className="stock-auto-state" data-testid="stock-auto-state">{on ? "On" : "Off"}</span>
      {on && <Running g={g} doc={doc} mine={mine} />}
      <span className="stock-auto-actions"><Actions g={g} doc={doc} close={close} /></span>
      <Last doc={doc} />
    </section>
  );
}

function OffLine({ g, docs }: { g: StockUploadApi; docs: readonly AutoDoc[] }) {
  return (
    <section className="stock-auto" aria-label="Auto upload" data-testid="stock-auto">
      <strong>⏱ Auto upload</strong>
      <span className="stock-auto-state" data-testid="stock-auto-state">Off</span>
      <span className="stock-auto-line">Keeps enough files in review at Adobe Stock, Shutterstock and 123RF: looks there, uploads your factory, submits. Puts new sheets on Creative Market every day.</span>
      <span className="stock-auto-actions"><TurnOn g={g} /></span>
      {docs.map((doc) => <Last key={doc.stock} doc={doc} named />)}
    </section>
  );
}

export default function StockAutoStrip({ g, mine }: { g: StockUploadApi; mine: boolean }) {
  const docs = useSyncExternalStore(subscribeAuto, autoDocs);
  const { onTop, close } = useOnTop(docs);
  const mount = useTopMount();
  if (onTop.length === 0) return <OffLine g={g} docs={docs} />;
  const lines = onTop.map((doc) => <StockLine key={doc.stock} g={g} doc={doc} mine={mine} close={() => close(doc.stock)} />);
  return mount === null ? <>{lines}</> : createPortal(lines, mount);
}
