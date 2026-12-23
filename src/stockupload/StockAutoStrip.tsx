// StockAutoStrip.tsx — the line of ⏱ Auto upload in the Upload tab: on or off, the
// clock to the next step, what may be added then, and what happened last.
import { useEffect, useState, useSyncExternalStore } from "react";
import { turnedOff } from "./automodel";
import { useAutoForecast } from "./autoplan";
import { getAuto, setAutoState, subscribeAuto } from "./autostore";
import { autoLine } from "./autowords";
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

function Running({ g, mine }: { g: StockUploadApi; mine: boolean }) {
  const doc = useSyncExternalStore(subscribeAuto, getAuto);
  const now = useNow();
  const forecast = useAutoForecast(g, doc.settings.factoryId, doc.settings.times);
  const line = autoLine(doc, forecast, now);
  return (
    <span className="stock-auto-line" data-testid="stock-auto-line">
      {line.what}{line.clock !== "" && <> in <b className="stock-auto-clock" data-testid="stock-auto-clock">{line.clock}</b></>}
      {line.then !== "" && ` · ${line.then}`}
      {!mine && " · another open window of the app does it"}
    </span>
  );
}

function Actions({ g, on }: { g: StockUploadApi; on: boolean }) {
  if (!on) return <button type="button" className="svg-btn" data-testid="stock-auto-open" onClick={g.openAuto}>▶ Turn on…</button>;
  return (
    <>
      <button type="button" className="svg-btn tiny" data-testid="stock-auto-now" title="Do the next step now, without waiting for the clock"
        onClick={() => setAutoState({ ...getAuto().state, nextAt: Date.now() })}>Do it now</button>
      <button type="button" className="svg-btn tiny" data-testid="stock-auto-open" onClick={g.openAuto}>⚙ Settings</button>
      <button type="button" className="svg-btn tiny danger" data-testid="stock-auto-stop" title="Nothing more is started; what runs now ends by itself, or press Cancel in its bar"
        onClick={() => setAutoState(turnedOff(Date.now(), "Turned off"))}>■ Turn off</button>
    </>
  );
}

export default function StockAutoStrip({ g, mine }: { g: StockUploadApi; mine: boolean }) {
  const { state } = useSyncExternalStore(subscribeAuto, getAuto);
  const on = state.since > 0;
  return (
    <section className={`stock-auto${on ? " is-on" : ""}`} aria-label="Auto upload to Adobe Stock" data-testid="stock-auto">
      <strong>⏱ Auto upload · Adobe Stock</strong>
      <span className="stock-auto-state" data-testid="stock-auto-state">{on ? "On" : "Off"}</span>
      {on ? <Running g={g} mine={mine} /> : <span className="stock-auto-line">Keeps enough files in review: looks at Adobe, uploads your factory, submits.</span>}
      <span className="stock-auto-actions"><Actions g={g} on={on} /></span>
      {state.last !== null && (
        <small className={`stock-auto-last${state.last.err ? " is-error" : ""}`} role="status" data-testid="stock-auto-last">
          Last, {new Date(state.last.at).toLocaleString()}: {state.last.text}
        </small>
      )}
    </section>
  );
}
