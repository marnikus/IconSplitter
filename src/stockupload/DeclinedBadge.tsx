// DeclinedBadge.tsx — the small red "✕ Declined · Too similar" (2026-12-23), the
// same in the upload history and beside an image in the Upload list.
import { memo } from "react";
import type { DeclinedMark } from "../lib/stockupload/declined";
import { declineWords } from "../lib/stockupload/declinereasons";
import { useDeclined } from "./declinedmarks";

export function DeclinedLabel({ stockName, mark, testid }: { stockName: string; mark: DeclinedMark; testid?: string }) {
  const title = `${stockName} did not accept it: ${mark.label || "no reason given"} (checked ${new Date(mark.at).toLocaleDateString()})`;
  return (
    <span className="svg-badge declined stock-declined" data-testid={testid} title={title}>
      <i aria-hidden="true">✕</i> Declined · {declineWords(mark)}
    </span>
  );
}

function DeclinedBadge({ itemId }: { itemId: string }) {
  const item = useDeclined(itemId);
  return item === null ? null : <DeclinedLabel stockName={item.stockName} mark={item.mark} testid={`stock-declined-${itemId}`} />;
}
export default memo(DeclinedBadge);
