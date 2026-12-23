// StockDeclinedDialog.tsx — "✕ Adobe declined" (2026-12-23, docs/current/sor/
// stock-upload-adobe-declined.md; user: "make review of all images in Adobe Stock,
// tab Not accepted … user can specify how many images from the past"). The numbers
// of now, how many images back to check, and Start. The check only looks at Adobe.
import { useState } from "react";
import { useProcessSlot } from "../ui/useProcessSlot";
import { adobeSlot, beginDeclinedCheck } from "./adoberun";
import DeclinedNumbers, { useDeclineStats } from "./DeclinedNumbers";
import { ADOBE_STOCK_ID, declinedItems } from "./declinedmarks";
import { loadDeclinedCount, parseDeclinedCount, saveDeclinedCount } from "./declinedsettings";
import type { StockUploadApi } from "./useStockUpload";

function useDeclinedWindow(g: StockUploadApi) {
  const run = useProcessSlot(adobeSlot);
  const [limit, setLimit] = useState(() => String(loadDeclinedCount()));
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const count = parseDeclinedCount(limit);
  const why = run !== null && run.end === null ? "An Adobe run is working — see the bar at the top."
    : count === null ? "Write how many images to check, 1 to 10000." : null;
  const start = async () => {
    if (why !== null || count === null || asking) return;
    setAsking(true);
    saveDeclinedCount(count);
    const refused = await beginDeclinedCheck(g.model.prefs.bridgeUrl, count);
    setProblem(refused);
    setAsking(false);
    if (refused === null) g.closeDialog(); // the bar under this window tells what to do next: sign in
  };
  return { limit, setLimit, asking, problem, why, start };
}

/** Ticks the declined images that are in the Upload list now. */
function SelectDeclined({ g }: { g: StockUploadApi }) {
  useDeclineStats(ADOBE_STOCK_ID); // again when the history changes
  const declined = declinedItems();
  const ids = g.visible.map((item) => item.id).filter((id) => declined.has(id));
  return (
    <button type="button" className="svg-btn" data-testid="stock-declined-select" disabled={ids.length === 0}
      title="Select the declined images that are in the Upload list now" onClick={() => { g.selectIds(ids); g.closeDialog(); }}>
      Select declined in the list ({ids.length})
    </button>
  );
}

/** How many images back from today, and what the check does. */
function HowMany({ limit, onChange }: { limit: string; onChange: (text: string) => void }) {
  return (
    <>
      <label className="stock-declined-limit">
        <span>Check the last</span>
        <input type="number" min={1} max={10000} className="svg-input" data-testid="stock-declined-limit" value={limit} onChange={(e) => onChange(e.target.value)} />
        <span>images in Adobe’s tab <b>Not accepted</b></span>
      </label>
      <p className="svg-note">Opens the Adobe Stock window, looks at each image to read why it was declined, and marks it red in Upload history and in the list. Nothing on Adobe is changed. The images are opened one by one, so many of them take a while.</p>
    </>
  );
}

export default function StockDeclinedDialog({ g }: { g: StockUploadApi }) {
  const w = useDeclinedWindow(g);
  return (
    <div className="svg-backdrop" data-testid="stock-declined-backdrop" onClick={g.closeDialog}>
      <section className="svg-modal" role="dialog" aria-modal="true" aria-labelledby="stock-declined-title" data-testid="stock-declined-dialog"
        onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Escape") g.closeDialog(); }}>
        <header className="svg-modal-head">
          <h2 id="stock-declined-title">✕ Declined by Adobe Stock</h2>
          <button type="button" className="svg-btn tiny" data-testid="stock-declined-close" onClick={g.closeDialog}>Close</button>
        </header>
        <div className="svg-modal-body stock-adobe-body">
          <DeclinedNumbers stockId={ADOBE_STOCK_ID} />
          <HowMany limit={w.limit} onChange={w.setLimit} />
          {w.problem !== null && <p className="stock-factory-note is-error" role="alert" data-testid="stock-declined-problem">Not started: {w.problem}</p>}
        </div>
        <footer className="svg-modal-foot stock-adobe-foot">
          {w.why !== null && <span className="svg-note" data-testid="stock-declined-why">{w.why}</span>}
          <SelectDeclined g={g} />
          <button type="button" className="svg-btn primary" data-testid="stock-declined-start" disabled={w.why !== null || w.asking} onClick={() => { void w.start(); }}>
            {w.asking ? "Starting…" : "▶ Check on Adobe"}
          </button>
        </footer>
      </section>
    </div>
  );
}
