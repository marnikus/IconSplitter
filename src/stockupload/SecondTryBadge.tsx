// SecondTryBadge.tsx — the small yellow "↻ Second attempt · 123RF" (2026-12-30) beside an image in the Upload list and its grid,
// and beside a file in the upload history: the stock's page said "Upload unsuccessful", so it goes again with the next upload.
import { memo } from "react";
import type { RowBadgeState } from "../lib/upload/rowbadge";
import { useSecondTry } from "./secondtrymarks";

export function SecondTryLabel({ title, text, testid }: { title: string; text: string; testid?: string }) {
  return <span className="svg-badge warning stock-second-try" data-testid={testid} title={title}>↻ {text}</span>;
}

function SecondTryBadge({ itemId, state }: { itemId: string; state: RowBadgeState }) {
  const again = useSecondTry(itemId, state);
  if (again === null) return null;
  const { stockName, why, at, times } = again;
  const title = `${why} (${new Date(at).toLocaleString()}). It is not counted as uploaded; the next upload to ${stockName} takes it again. Is it there after all? Put the badge ${stockName} on this row.`;
  return <SecondTryLabel testid={`stock-second-try-${itemId}`} title={title} text={`Second attempt · ${stockName}${times > 1 ? ` · ${times}× unsuccessful` : ""}`} />;
}
export default memo(SecondTryBadge);
