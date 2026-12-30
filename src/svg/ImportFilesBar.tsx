// ImportFilesBar.tsx — "⇪ Import versions + AI sources" on Generate SVG's 🗄 Database source bar (2026-12-30,
// docs/current/sor/library-db-icon-files.md): every SVG version and AI picture of the listed icons, from the folders they
// were taken from, into the database; then the list is read again and the rows show them. The run reports through the ONE
// progress bar (RULE 27): live counts, Cancel before the next batch, the outcome stays until its ✕.
import { useCallback, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { importFilesOf, importSummary, type ImportRun } from "../library/importfiles";
import type { BarStatus } from "../lib/processprogress";
import { processTotals } from "../lib/processprogress";
import { log } from "../log/logstore";
import ProcessProgressBar from "../ui/ProcessProgressBar";

interface Shown { id: string; run: ImportRun; status: BarStatus }

const statusOf = (run: ImportRun): BarStatus =>
  run.cancelled ? "cancelled" : run.error !== null ? "failed" : run.sum.missing > 0 || run.sum.notInDatabase > 0 ? "warning" : "completed";

const HEADINGS: Record<BarStatus, string> = {
  running: "Importing versions and AI sources…", completed: "Versions and AI sources imported", warning: "Versions and AI sources imported — some files were not found",
  failed: "Import of versions and AI sources stopped", cancelled: "Import of versions and AI sources cancelled",
};

const TITLE = "Takes every SVG version and AI picture of the listed icons from the folders they were taken from into the database, so they are there without any folder. Nothing is approved or changed.";

/** Same portal stack as every other process bar, so it cannot be missed. */
function mount(content: ReactNode): ReactNode {
  const target = document.getElementById("svg-progress-mount");
  return target === null ? content : createPortal(content, target);
}

function useImportRun(ids: readonly string[], onDone: () => void) {
  const [shown, setShown] = useState<Shown | null>(null);
  const stop = useRef<AbortController | null>(null);
  const start = useCallback(async () => {
    const id = `import-files-${Date.now()}`, ctl = new AbortController();
    stop.current = ctl;
    setShown({ id, status: "running", run: { done: 0, total: ids.length, sum: { icons: 0, notInDatabase: 0, drawings: 0, pictures: 0, kept: 0, missing: 0 }, error: null, cancelled: false } });
    const run = await importFilesOf(ids, { signal: ctl.signal, onBatch: (r) => setShown({ id, status: "running", run: r }) });
    stop.current = null;
    setShown({ id, status: statusOf(run), run });
    log({ level: run.error === null ? "info" : "warn", feature: "library", action: "import-files", detail: `Import versions + AI sources: ${run.done} of ${run.total} icons — ${importSummary(run)}` });
    onDone();
  }, [ids, onDone]);
  return { shown, start, cancel: () => stop.current?.abort(), dismiss: () => setShown(null) };
}

export default function ImportFilesBar({ ids, onDone }: { ids: readonly string[]; onDone: () => void }) {
  const { shown, start, cancel, dismiss } = useImportRun(ids, onDone);
  const running = shown?.status === "running", totals = processTotals(shown === null ? null : { done: shown.run.done, total: shown.run.total });
  return (
    <>
      <button type="button" className="svg-btn" data-testid="svg-import-files" title={TITLE} disabled={running || ids.length === 0} onClick={() => { void start(); }}>
        ⇪ Import versions + AI sources
      </button>
      {shown !== null && mount(
        <ProcessProgressBar prefix="svg-import-files" theme="svg" title={HEADINGS[shown.status]}
          detail={`${totals.done} of ${totals.total} icons`} done={totals.done} total={totals.total} remaining={totals.left}
          percent={shown.status === "completed" ? 100 : totals.percent} note={importSummary(shown.run)} status={shown.status} runId={shown.id}
          leading={<span aria-hidden="true">⇪</span>} onCancel={cancel} onReview={dismiss} onDismiss={dismiss} />,
      )}
    </>
  );
}
