// pairgather.ts — records that many workers finish one by one, saved together (2026-12-26, docs/current/sor/folder-saving.md).
// The first one goes at once; what is finished while it is on its way goes in the next request, and so on.
import type { DirHandleLike } from "../lib/fs";
import type { PairMeta } from "../lib/pairmeta";
import { savePairFiles, type PairSave } from "./pairsave";

/** Saves one pair file; rejects when it could not be saved. */
export type SavePair = (path: string, meta: PairMeta) => Promise<void>;
type Waiting = PairSave & { done: () => void; failed: (error: unknown) => void };

/** `byBrowser`: how the browser writes what the helper cannot. */
export function gatherSaves(root: DirHandleLike, byBrowser: Parameters<typeof savePairFiles>[2]): SavePair {
  const waiting: Waiting[] = [];
  let busy = false;
  const send = async () => {
    while (waiting.length > 0) {
      const batch = waiting.splice(0), lost = await savePairFiles(root, batch, byBrowser);
      for (const w of batch) if (lost.has(w.path)) w.failed(lost.get(w.path)); else w.done();
    }
    busy = false;
  };
  return (path, meta) => new Promise((done, failed) => {
    waiting.push({ path, meta, done, failed });
    if (busy) return;
    busy = true;
    void Promise.resolve().then(send);
  });
}
