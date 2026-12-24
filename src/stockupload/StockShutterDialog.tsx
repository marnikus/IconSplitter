// StockShutterDialog.tsx — "✔ Shutterstock submit" (2026-12-23, docs/current/sor/
// stock-upload-shutterstock-web.md): what the run will do and the one answer it gives for
// every file: the category. This window IS the confirmation (RULE 20): one press on Start,
// and nothing is sent before it. It needs no open folder; when one is open, its titles and
// keywords help a file that has none on Shutterstock.

import { useMemo, useState } from "react";
import { shutterFilesOf } from "../lib/stockupload/shutterstock";
import { useProcessSlot } from "../ui/useProcessSlot";
import { adobeSlot, beginShutterRun } from "./adoberun";
import { shutterCombines } from "./shuttersettings";
import { ShutterAnswers, useShutterAnswers } from "./StockShutterAnswers";
import type { StockUploadApi } from "./useStockUpload";

function useShutterWindow(g: StockUploadApi) {
  const run = useProcessSlot(adobeSlot);
  const answers = useShutterAnswers();
  const [trial, setTrial] = useState(false);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const combine = shutterCombines(g);
  const files = useMemo(() => shutterFilesOf(g.items, combine), [g.items, combine]);
  const why = run !== null && run.end === null ? "A run is working — see the bar at the top."
    : g.model.uploading ? "An upload is still sending files — start when it has ended." : null;
  const start = async () => {
    if (why !== null || asking) return;
    setAsking(true);
    const refused = await beginShutterRun(g.model.prefs.bridgeUrl, { ...answers.settings, files, stopBeforeSubmit: trial });
    setProblem(refused);
    setAsking(false);
    if (refused === null) g.closeDialog(); // the bar under this window tells what to do next: sign in
  };
  return { answers, trial, setTrial, asking, problem, files, why, start };
}
type ShutterWindow = ReturnType<typeof useShutterWindow>;

/** Only for a file that Shutterstock cannot take as it is. */
function Texts({ count }: { count: number }) {
  return (
    <p className="svg-note" data-testid="stock-shutter-texts">
      No folder has to be open. Only a file without a title or with too few keywords needs one: they are added from the list that is open here
      (now <b data-testid="stock-shutter-known">{count}</b> files with accepted metadata). Without it, that file stays and is named at the end.
    </p>
  );
}

function Steps() {
  return (
    <ol className="stock-adobe-steps">
      <li>Opens a browser window with your Shutterstock tab <b>Not submitted</b>. Sign in there once; it is remembered. If Shutterstock refuses that window, sign in with <b>stock_login.bat</b> first.</li>
      <li><b>Selects all files</b> waiting there, sets the category below for those without one, and saves.</li>
      <li>Selects them and presses <b>Submit</b>, page by page. If Shutterstock then asks something, you answer it in its window.</li>
      <li>At the end a window tells how many files were sent, how many stayed, and why. Nothing is deleted.</li>
    </ol>
  );
}

function Answers({ w }: { w: ShutterWindow }) {
  return (
    <>
      <ShutterAnswers {...w.answers} />
      <label className="stock-adobe-choice">
        <input type="checkbox" data-testid="stock-shutter-trial" checked={w.trial} onChange={(e) => w.setTrial(e.target.checked)} />
        <span><b>Test run:</b> do not press Submit. The category of the first page’s files is really set and saved on Shutterstock, then a window here tells whether every step worked. Nothing is sent.</span>
      </label>
    </>
  );
}

export default function StockShutterDialog({ g }: { g: StockUploadApi }) {
  const w = useShutterWindow(g);
  return (
    <div className="svg-backdrop" data-testid="stock-shutter-backdrop" onClick={g.closeDialog}>
      <section className="svg-modal wide" role="dialog" aria-modal="true" aria-labelledby="stock-shutter-title" data-testid="stock-shutter-dialog"
        onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Escape") g.closeDialog(); }}>
        <header className="svg-modal-head">
          <h2 id="stock-shutter-title">✔ Submit to Shutterstock</h2>
          <button type="button" className="svg-btn tiny" data-testid="stock-shutter-close" onClick={g.closeDialog}>Close</button>
        </header>
        <div className="svg-modal-body stock-adobe-body">
          <Steps />
          <Texts count={w.files.length} />
          <Answers w={w} />
          {w.problem !== null && <p className="stock-factory-note is-error" role="alert" data-testid="stock-shutter-problem">Not started: {w.problem}</p>}
        </div>
        <footer className="svg-modal-foot stock-adobe-foot">
          {w.why !== null && <span className="svg-note" data-testid="stock-shutter-why">{w.why}</span>}
          <button type="button" className="svg-btn primary" data-testid="stock-shutter-start" disabled={w.why !== null || w.asking} onClick={() => { void w.start(); }}>
            {w.asking ? "Starting…" : w.trial ? "▶ Start the test run" : "▶ Start"}
          </button>
        </footer>
      </section>
    </div>
  );
}
