// StockRf123Dialog.tsx — "✔ 123RF submit" (2026-12-26, docs/current/sor/stock-upload-123rf-web.md):
// what the run will do on 123RF's website after the FTP upload, and what its "Proceed" agrees
// to in the user's name. This window IS the confirmation (RULE 20): one press on Start, and
// nothing is sent before it. It needs no open folder.

import { useState } from "react";
import { RF123_STATEMENTS, RF123_VECTOR_RULE, rf123SentOf } from "../lib/stockupload/rf123submit";
import { useProcessSlot } from "../ui/useProcessSlot";
import { adobeSlot, beginRf123Run } from "./adoberun";
import { getStockUploadBatches } from "./batchhistorystore";
import type { StockUploadApi } from "./useStockUpload";

function useRf123Window(g: StockUploadApi) {
  const run = useProcessSlot(adobeSlot);
  const [trial, setTrial] = useState(false);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const why = run !== null && run.end === null ? "A run is working — see the bar at the top."
    : g.model.uploading ? "An upload is still sending files — start when it has ended." : null;
  const start = async () => {
    if (why !== null || asking) return;
    setAsking(true);
    const stocks = new Set(g.presetState.presets.filter((p) => p.template === "123rf").map((p) => p.id));
    const refused = await beginRf123Run(g.model.prefs.bridgeUrl, { sent: rf123SentOf(getStockUploadBatches(), stocks, Date.now()), stopBeforeSubmit: trial });
    setProblem(refused);
    setAsking(false);
    if (refused === null) g.closeDialog(); // the bar under this window tells what to do next: sign in
  };
  return { trial, setTrial, asking, problem, why, start };
}

function Steps() {
  return (
    <ol className="stock-adobe-steps">
      <li>Opens a browser window with your 123RF page <b>Manage Content</b>. Sign in there once; it is remembered. If 123RF refuses that window, sign in with <b>stock_login.bat</b> first.</li>
      <li>Presses <b>Upload content → Vectors → Commercial → Upload via FTP</b>, so that 123RF takes your files out of its FTP folder.</li>
      <li>Checks 123RF’s list against the files uploaded from here. A missing file is named at the end. Then it presses <b>Proceed</b>.</li>
      <li>Loads tab <b>Draft</b> again until the files are there. This takes about 1–3 minutes.</li>
      <li><b>Selects all files</b> on the page and presses <b>Submit</b>, page by page. Files that already waited in Draft go too.</li>
      <li>At the end a window tells how many files were sent, how many stayed, and why. Nothing is deleted.</li>
    </ol>
  );
}

function Terms() {
  return (
    <div className="stock-adobe-terms" data-testid="stock-rf123-terms">
      <p>With <b>Proceed</b> you agree to 123RF’s <a href="https://www.123rf.com/contributor/agreement" target="_blank" rel="noopener noreferrer">Content Contributor Agreement</a>, and you state for all these files:</p>
      <ul>{RF123_STATEMENTS.map((line) => <li key={line}>{line}</li>)}</ul>
      <p>123RF’s rule for vectors: “{RF123_VECTOR_RULE}”</p>
    </div>
  );
}

function TrialChoice({ on, set }: { on: boolean; set: (on: boolean) => void }) {
  return (
    <label className="stock-adobe-choice">
      <input type="checkbox" data-testid="stock-rf123-trial" checked={on} onChange={(e) => set(e.target.checked)} />
      <span><b>Test run:</b> do not press Submit. 123RF really takes the files in, with your agreement, and they wait in Draft. Then a window here tells whether every step worked. Nothing is sent to review.</span>
    </label>
  );
}

export default function StockRf123Dialog({ g }: { g: StockUploadApi }) {
  const w = useRf123Window(g);
  return (
    <div className="svg-backdrop" data-testid="stock-rf123-backdrop" onClick={g.closeDialog}>
      <section className="svg-modal wide" role="dialog" aria-modal="true" aria-labelledby="stock-rf123-title" data-testid="stock-rf123-dialog"
        onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Escape") g.closeDialog(); }}>
        <header className="svg-modal-head">
          <h2 id="stock-rf123-title">✔ Submit to 123RF</h2>
          <button type="button" className="svg-btn tiny" data-testid="stock-rf123-close" onClick={g.closeDialog}>Close</button>
        </header>
        <div className="svg-modal-body stock-adobe-body">
          <Steps />
          <Terms />
          <TrialChoice on={w.trial} set={w.setTrial} />
          {w.problem !== null && <p className="stock-factory-note is-error" role="alert" data-testid="stock-rf123-problem">Not started: {w.problem}</p>}
        </div>
        <footer className="svg-modal-foot stock-adobe-foot">
          {w.why !== null && <span className="svg-note" data-testid="stock-rf123-why">{w.why}</span>}
          <button type="button" className="svg-btn primary" data-testid="stock-rf123-start" disabled={w.why !== null || w.asking} onClick={() => { void w.start(); }}>
            {w.asking ? "Starting…" : w.trial ? "▶ Start the test run" : "▶ Start"}
          </button>
        </footer>
      </section>
    </div>
  );
}
