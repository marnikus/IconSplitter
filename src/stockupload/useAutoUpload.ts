// useAutoUpload.ts — keeps ⏱ Auto upload going while the Upload tab is mounted
// (Workbench mounts it at the start when it is on). Of several open windows of the
// app only one works: the one that holds the browser's lock — and, as every browser
// has the same settings since they are in the database (2026-12-24), the helper's
// lease (tools/bridge/library/lease.mjs).

import { useEffect, useRef, useState } from "react";
import { askLease } from "../lib/library/state";
import { currentDatabase, databaseUrl, pullState } from "../state/dbstate";
import { autoTick } from "./autodriver";
import { resumed } from "./automodel";
import { autoDocs, setAutoState } from "./autostore";
import type { StockUploadApi } from "./useStockUpload";

const AUTO_LOCK = "iconSplitter.autoUpload";
export const AUTO_LEASE = "autoUpload";
const TICK_MS = 1000;
/** The helper forgets a window it has not heard of for 150 s. */
const LEASE_MS = 20_000;

/** Not every browser has it (and only on a safe address): then this window works alone. */
const lockManager = (): LockManager | null => (navigator as { locks?: LockManager | null }).locks ?? null;

/** True in the one window that does the work. The lock also keeps the browser from freezing a page in the background. */
function useAutoLock(): boolean {
  const [mine, setMine] = useState(() => lockManager() === null);
  useEffect(() => {
    const locks = lockManager();
    if (locks === null) return undefined;
    const leave = new AbortController();
    let release = () => undefined as void;
    locks.request(AUTO_LOCK, { signal: leave.signal }, () => {
      setMine(true);
      return new Promise<void>((resolve) => { release = resolve; });
    }).catch(() => undefined); // left before it was our turn
    return () => { leave.abort(); release(); };
  }, []);
  return mine;
}

/** Asks for the lease again and again; a helper that does not answer changes nothing (nothing can be uploaded meanwhile either). */
function keepLease(everyMs: number, told: (mine: boolean) => void): () => void {
  const url = databaseUrl(), id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  let left = false, mine = false;
  const askFor = async () => {
    const got = await askLease({ name: AUTO_LEASE, id }, url);
    if (left || !got.ok || got.value.mine === mine) return;
    mine = got.value.mine;
    if (mine) await pullState(); // what the window before did last
    if (!left) told(mine);
  };
  void askFor();
  const timer = setInterval(() => { void askFor(); }, everyMs);
  const letGo = () => { left = true; clearInterval(timer); void askLease({ name: AUTO_LEASE, id, release: true }, url); };
  window.addEventListener("pagehide", letGo);
  return () => { window.removeEventListener("pagehide", letGo); letGo(); };
}

/** True while no other browser does the work. Without the database there is no other browser with these settings. */
function useAutoLease(wanted: boolean, everyMs: number): boolean {
  const [mine, setMine] = useState(() => currentDatabase() === null);
  useEffect(() => (wanted && currentDatabase() !== null ? keepLease(everyMs, setMine) : undefined), [wanted, everyMs]);
  return mine;
}

export function useAutoUpload(g: StockUploadApi, leaseMs = LEASE_MS): boolean {
  const ref = useRef(g);
  ref.current = g;
  const lock = useAutoLock();
  const lease = useAutoLease(lock, leaseMs);
  const mine = lock && lease;
  useEffect(() => {
    if (!mine) return undefined;
    for (const doc of autoDocs()) {
      const next = resumed(doc, Date.now());
      if (next !== doc.state) setAutoState(doc.stock, next);
    }
    const timer = setInterval(() => { void autoTick(ref.current); }, TICK_MS);
    return () => clearInterval(timer);
  }, [mine]);
  return mine;
}
