// useAutoUpload.ts — keeps ⏱ Auto upload going while the Upload tab is mounted
// (Workbench mounts it at the start when it is on). Of several open windows of the
// app only one works: the one that holds the browser's lock.

import { useEffect, useRef, useState } from "react";
import { autoTick } from "./autodriver";
import { resumed } from "./automodel";
import { autoDocs, setAutoState } from "./autostore";
import type { StockUploadApi } from "./useStockUpload";

const AUTO_LOCK = "iconSplitter.autoUpload";
const TICK_MS = 1000;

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

export function useAutoUpload(g: StockUploadApi): boolean {
  const ref = useRef(g);
  ref.current = g;
  const mine = useAutoLock();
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
