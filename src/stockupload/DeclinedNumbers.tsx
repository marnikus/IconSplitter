// DeclinedNumbers.tsx — the small statistic: how many files went to a stock, how
// many it did not accept, and why (2026-12-23). Counted from the upload history.
import { useMemo, useSyncExternalStore } from "react";
import { declineStats, type DeclineStats } from "../lib/stockupload/declined";
import { getStockUploadBatches, subscribeStockUploadBatches } from "./batchhistorystore";

export function useDeclineStats(stockId: string): DeclineStats {
  const batches = useSyncExternalStore(subscribeStockUploadBatches, getStockUploadBatches);
  return useMemo(() => declineStats(batches, stockId), [batches, stockId]);
}

/** "1.9%"; nothing while there is nothing to divide. */
export const shareOf = ({ uploaded, declined }: DeclineStats): string =>
  (uploaded === 0 || declined === 0 ? "" : ` (${(declined / uploaded * 100).toFixed(1)}%)`);

export default function DeclinedNumbers({ stockId }: { stockId: string }) {
  const stats = useDeclineStats(stockId);
  return (
    <>
      <div className="stock-adobe-numbers">
        <p data-testid="stock-declined-uploaded"><strong>{stats.uploaded}</strong> files uploaded to Adobe Stock</p>
        <p data-testid="stock-declined-count" className="stock-declined-number"><strong>{stats.declined}</strong> declined{shareOf(stats)}</p>
      </div>
      {stats.reasons.length > 0 && (
        <ul className="stock-adobe-why" data-testid="stock-declined-reasons">
          {stats.reasons.map((r) => <li key={r.label}><b>{r.count}</b> {r.label} </li>)}
        </ul>
      )}
      <p className="svg-note">Counted from this app’s upload history. Declined: what the checks have found so far.</p>
    </>
  );
}
