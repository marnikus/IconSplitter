// StockShutterDialog.tsx — "✔ Shutterstock submit" (2026-12-23, docs/current/sor/
// stock-upload-shutterstock-web.md): what the run will do and the one answer it gives for
// every file: the category. This window IS the confirmation (RULE 20): one press on Start,
// and nothing is sent before it. It needs no open folder; when one is open, its titles and
// keywords help a file that has none on Shutterstock.

import { useMemo, useState } from "react";
import { SHUTTER_CATEGORIES, shutterFilesOf } from "../lib/stockupload/shutterstock";
import { useProcessSlot } from "../ui/useProcessSlot";
import { adobeSlot, beginShutterRun } from "./adoberun";
import { loadShutterSettings, saveShutterSettings, type ShutterSettings } from "./shuttersettings";
import type { StockUploadApi } from "./useStockUpload";

/** The stock's own "title + description" choice, as for an upload to it. */
function combines(g: StockUploadApi): boolean {
  const id = g.presetState.presets.find((p) => p.template === "shutterstock")?.id ?? "";
  return g.presetState.targetOptions?.[id]?.combineTitleDescription ?? g.model.prefs.combineTitleDescription;
}

function useShutterWindow(g: StockUploadApi) {
  const run = useProcessSlot(adobeSlot);
  const [settings, setSettings] = useState(loadShutterSettings);
  const [trial, setTrial] = useState(false);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const combine = combines(g);
  const files = useMemo(() => shutterFilesOf(g.items, combine), [g.items, combine]);
  const why = run !== null && run.end === null ? "A run is working — see the bar at the top."
    : g.model.uploading ? "An upload is still sending files — start when it has ended." : null;
  const start = async () => {
    if (why !== null || asking) return;
    setAsking(true);
    const refused = await beginShutterRun(g.model.prefs.bridgeUrl, { ...settings, files, stopBeforeSubmit: trial });
    setProblem(refused);
    setAsking(false);
    if (refused === null) g.closeDialog(); // the bar under this window tells what to do next: sign in
  };
  const choose = (patch: Partial<ShutterSettings>) => { const next = { ...settings, ...patch }; setSettings(next); saveShutterSettings(next); };
  return { ...settings, choose, trial, setTrial, asking, problem, files, why, start };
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

/** Two ways to do the same steps (user, 2026-12-23: "add this as second option … vision submission"). */
function How({ w }: { w: ShutterWindow }) {
  const way = (vision: boolean, id: string, name: string, text: string) => (
    <label className="stock-adobe-choice">
      <input type="radio" name="stock-shutter-how" data-testid={`stock-shutter-how-${id}`} checked={w.vision === vision} onChange={() => w.choose({ vision })} />
      <span><b>{name}</b> {text}</span>
    </label>
  );
  return (
    <fieldset className="stock-shutter-how" data-testid="stock-shutter-how">
      <legend className="svg-label">How the robot works the page</legend>
      {way(false, "code", "Page code:", "finds the fields and buttons in the page’s code. Fast.")}
      {way(true, "vision", "Vision:", "looks at the page like you do: recognizes the texts and clicks with its own mouse; yours stays free. The recognition is done by Windows on this computer. Slower. The page is shown enlarged meanwhile; other windows may cover it.")}
    </fieldset>
  );
}

function Answers({ w }: { w: ShutterWindow }) {
  return (
    <>
      <label className="svg-field stock-adobe-category">
        <span className="svg-label">Category for files without one</span>
        <select className="svg-input" data-testid="stock-shutter-category" value={w.category} onChange={(e) => w.choose({ category: e.target.value })}>
          {SHUTTER_CATEGORIES.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
      </label>
      <How w={w} />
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
