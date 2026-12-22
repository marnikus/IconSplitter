// StockAdobeDialog.tsx — "✔ Adobe submit" (2026-12-22, docs/current/sor/
// stock-upload-adobe-web.md; user: "automatically approve all files in tab New").
// What the run will do, the three answers it gives for every file, and Adobe's
// own statements it agrees to in the user's name. This window IS the confirmation
// (RULE 20): one press on Start, and nothing is sent before it.

import { useEffect, useMemo, useState } from "react";
import { ADOBE_CATEGORIES, ADOBE_STATEMENTS } from "../lib/stockupload/adobecategories";
import type { AdobeAi } from "../lib/stockupload/adobewebclient";
import { planHandmade, type HandmadePlan } from "../lib/stockupload/handmade";
import { useProcessSlot } from "../ui/useProcessSlot";
import { adobeSlot, beginAdobeRun } from "./adoberun";
import { files } from "./adobewords";
import { loadAdobeSettings, saveAdobeSettings, type AdobeSettings } from "./adobesettings";
import { getStockUploadBatches } from "./batchhistorystore";
import { loadHandmadeMarks, useHandmadeMarks } from "./handmadestore";
import type { StockUploadApi } from "./useStockUpload";

const aiChoices = (byHand: number): ReadonlyArray<readonly [answer: AdobeAi, label: string]> => [
  ["yes", byHand === 0 ? "Yes — tick Adobe’s box for all files" : `Yes — tick Adobe’s box, but not for the ${files(byHand)} made by hand`],
  ["no", "No — untick it for all files"],
  ["keep", "Mixed — I set the box on Adobe myself, leave it as it is"],
];

/** The files marked as made by hand on their rows, as they are stored now. */
function useHandmadePlan(g: StockUploadApi): HandmadePlan {
  const marks = useHandmadeMarks();
  useEffect(() => { loadHandmadeMarks(); }, []); // another tab of the app may have marked files
  return useMemo(() => planHandmade(marks, g.items, getStockUploadBatches()), [marks, g.items]);
}

function useAdobeWindow(g: StockUploadApi) {
  const byHand = useHandmadePlan(g);
  const run = useProcessSlot(adobeSlot);
  const [settings, setSettings] = useState(loadAdobeSettings);
  const [trial, setTrial] = useState(false);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (patch: Partial<AdobeSettings>) => { const next = { ...settings, ...patch }; setSettings(next); saveAdobeSettings(next); };
  const why = run !== null && run.end === null ? "A run is working — see the bar at the top."
    : g.model.uploading ? "An upload is still sending files — start when it has ended."
      : settings.ai === null ? "First answer: were these files made with generative AI?" : null;
  const start = async () => {
    if (settings.ai === null || why !== null || asking) return;
    setAsking(true);
    const refused = await beginAdobeRun(g.model.prefs.bridgeUrl, {
      category: settings.category, ai: settings.ai, stopBeforeSubmit: trial, ...(settings.ai === "yes" && byHand.names.length > 0 ? { byHand: byHand.names } : {}),
    });
    setProblem(refused);
    setAsking(false);
    if (refused === null) g.closeDialog(); // the bar under this window tells what to do next: sign in
  };
  return { settings, set, byHand, trial, setTrial, asking, problem, why, start };
}
type AdobeWindow = ReturnType<typeof useAdobeWindow>;

function Steps() {
  return (
    <ol className="stock-adobe-steps">
      <li>Opens a browser window with your Adobe Stock tab <b>New</b>. Sign in there once; it is remembered. If Adobe refuses that window, sign in with <b>stock_login.bat</b> first.</li>
      <li>Selects all files, sets the answers below, and shortens titles over 200 characters by dropping words from the end.</li>
      <li>When the files are green: <b>Submit</b>, agrees to the terms, selects all, <b>Submit</b> — at most 100 at a time, until tab New is done.</li>
      <li>At the end a window tells how many files were sent to review, how many stayed in tab New, and why. Nothing is deleted.</li>
    </ol>
  );
}

function Names({ names, id }: { names: readonly string[]; id: string }) {
  return <details data-testid={id}><summary>names</summary>{names.join(", ")}</details>;
}

/** Which files go without the box, and where that is decided: on their rows in the Upload list. */
function ByHand({ plan, used }: { plan: HandmadePlan; used: boolean }) {
  const { files: marked, shared } = plan;
  if (marked.length + shared.length === 0) return <>Some files made by hand? Untick “Created with AI” on their rows in the Upload list first: they go without the box.</>;
  if (!used) return <>The marks “made by hand” in the Upload list are not used with this answer.</>;
  return (
    <>
      {marked.length > 0 && <div>{files(marked.length)} marked as made by hand in the Upload list. A file that this app does not know gets the box.<Names id="stock-adobe-byhand-names" names={marked} /></div>}
      {shared.length > 0 && <div>{files(shared.length)} marked as made by hand, but a file created with AI has the same name: the box stays on.<Names id="stock-adobe-byhand-shared" names={shared} /></div>}
    </>
  );
}

function Answers({ w }: { w: AdobeWindow }) {
  return (
    <>
      <label className="svg-field stock-adobe-category">
        <span className="svg-label">Category for all files</span>
        <select className="svg-input" data-testid="stock-adobe-category" value={w.settings.category} onChange={(e) => w.set({ category: e.target.value })}>
          {ADOBE_CATEGORIES.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select>
      </label>
      <p className="svg-note">Recognizable people or property: <b>No</b> for all files.</p>
      <fieldset className="stock-adobe-ai" data-testid="stock-adobe-ai">
        <legend>Were these files made with generative AI?</legend>
        {aiChoices(w.byHand.files.length).map(([answer, label]) => (
          <label key={answer}>
            <input type="radio" name="stock-adobe-ai" data-testid={`stock-adobe-ai-${answer}`} checked={w.settings.ai === answer} onChange={() => w.set({ ai: answer })} />
            <span>{label}</span>
          </label>
        ))}
        <div className="stock-adobe-hands" data-testid="stock-adobe-byhand">
          <ByHand plan={w.byHand} used={w.settings.ai === null || w.settings.ai === "yes"} />
        </div>
      </fieldset>
      <label className="stock-adobe-trial">
        <input type="checkbox" data-testid="stock-adobe-trial" checked={w.trial} onChange={(e) => w.setTrial(e.target.checked)} />
        <span><b>Test run:</b> do not press the last Submit in Adobe’s last pop-up. Everything before it is really done, then a window here tells whether every step worked. Nothing is sent; the answers stay saved on Adobe.</span>
      </label>
    </>
  );
}

function Terms() {
  return (
    <div className="stock-adobe-terms" data-testid="stock-adobe-terms">
      <p>With Start you confirm, for all files and in your own name, what Adobe’s window asks:</p>
      <ul>{ADOBE_STATEMENTS.map((line) => <li key={line}>{line}</li>)}</ul>
    </div>
  );
}

export default function StockAdobeDialog({ g }: { g: StockUploadApi }) {
  const w = useAdobeWindow(g);
  return (
    <div className="svg-backdrop" data-testid="stock-adobe-backdrop" onClick={g.closeDialog}>
      <section className="svg-modal wide" role="dialog" aria-modal="true" aria-labelledby="stock-adobe-title" data-testid="stock-adobe-dialog"
        onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Escape") g.closeDialog(); }}>
        <header className="svg-modal-head">
          <h2 id="stock-adobe-title">✔ Submit to Adobe Stock</h2>
          <button type="button" className="svg-btn tiny" data-testid="stock-adobe-close" onClick={g.closeDialog}>Close</button>
        </header>
        <div className="svg-modal-body stock-adobe-body">
          <Steps />
          <Answers w={w} />
          <Terms />
          {w.problem !== null && <p className="stock-factory-note is-error" role="alert" data-testid="stock-adobe-problem">Not started: {w.problem}</p>}
        </div>
        <footer className="svg-modal-foot stock-adobe-foot">
          {w.why !== null && <span className="svg-note" data-testid="stock-adobe-why">{w.why}</span>}
          <button type="button" className="svg-btn primary" data-testid="stock-adobe-start" disabled={w.why !== null || w.asking} onClick={() => { void w.start(); }}>
            {w.asking ? "Starting…" : w.trial ? "▶ Start the test run" : "▶ Start"}
          </button>
        </footer>
      </section>
    </div>
  );
}
