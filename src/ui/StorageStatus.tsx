// StorageStatus.tsx — "is it saved?" in the top bar (2026-12-24,
// docs/current/sor/state-database.md): everything the app saves goes into the
// library database at once, and this sign is true at every moment.
//   saved   — the database has everything;
//   waiting — it does not answer: how many changes wait, and that they are kept;
//   moved   — another window chose another database: this one has to be loaded again;
//   browser — opened before a helper with a database was there: as soon as it is,
//             and nothing runs, the page loads again and its state moves over;
//   memory  — opened without the database on the user's word: nothing is saved.
import { useEffect, useState } from "react";
import { runningCount } from "../lib/runbusy";
import { databaseAnswers } from "../state/dbattach";
import { useSaveStatus, useWithout, type Without } from "../state/dbstate";
import type { SaveStatus } from "../state/dbstorage";

/** A helper that restarts itself is away for a few seconds: not worth a warning. */
const QUIET_MS = 4000;
const LOOK_MS = 10_000;
const reloadPage = (): void => { globalThis.location.reload(); };

type Shown = { state: "saved" | "waiting" | "moved" | "browser" | "memory"; text: string; title: string; button: string | null };

const fileOf = (path: string): string => path.replace(/^.*[\\/]/, "");
const changes = (n: number): string => `${n} change${n === 1 ? "" : "s"}`;

function savedOrNot(s: SaveStatus): Shown {
  if (s.moved) return { state: "moved", text: "⚠ The app uses another database now", title: "Another window chose another database. This window no longer saves — load it again.", button: "Load again" };
  if (s.problem !== null) return { state: "waiting", text: `⚠ ${changes(s.waiting)} not saved yet — ${s.problem}`, title: "Nothing is lost: the changes are kept and saved as soon as the database answers.", button: null };
  return { state: "saved", text: `✓ Saved in ${fileOf(s.path)}`, title: `Every setting, preset, template, history and page state is saved in ${s.path}`, button: null };
}

function without({ how, reason }: Without): Shown {
  if (how === "memory") return { state: "memory", text: "⚠ Opened without the database — nothing is saved", title: "Your settings are untouched in the database. Start run_ftp_bridge.bat and load the page again.", button: "Load again" };
  return { state: "browser", text: "⚠ Saved in this browser only", title: `No database: ${reason}. It moves there by itself as soon as it answers.`, button: null };
}

/** A problem is said when it lasts; `null` until then. */
function useLasting(s: SaveStatus | null): SaveStatus | null {
  const [, look] = useState(0);
  const quiet = s?.problem != null && s.since !== null && Date.now() - s.since < QUIET_MS && s.waiting === 0;
  useEffect(() => {
    if (!quiet) return undefined;
    const timer = setTimeout(() => look((n) => n + 1), QUIET_MS);
    return () => clearTimeout(timer);
  }, [quiet]);
  return quiet && s !== null ? { ...s, problem: null } : s;
}

/** Opened too early: looks for the database, and loads the page again when it is there and nothing runs. */
function useMoveLater(active: boolean, lookMs: number, reload: () => void): void {
  useEffect(() => {
    if (!active) return undefined;
    let done = false;
    const timer = setInterval(() => {
      if (done || runningCount() > 0) return;
      void databaseAnswers().then((there) => { if (there && !done && runningCount() === 0) { done = true; reload(); } });
    }, lookMs);
    return () => { done = true; clearInterval(timer); };
  }, [active, lookMs, reload]);
}

export default function StorageStatus({ reload = reloadPage, lookMs = LOOK_MS }: { reload?: () => void; lookMs?: number }) {
  const status = useLasting(useSaveStatus());
  const other = useWithout();
  useMoveLater(other?.how === "browser", lookMs, reload);
  const shown = status !== null ? savedOrNot(status) : other !== null ? without(other) : null;
  if (shown === null) return null;
  return <div className={`storage-status${shown.state === "saved" ? "" : " is-error"}`} data-testid="storage-status" data-state={shown.state} role="status" title={shown.title}>
    <span>{shown.text}</span>
    {shown.button !== null && <button type="button" className="svg-btn tiny" data-testid="storage-status-reload" onClick={reload}>{shown.button}</button>}
  </div>;
}
