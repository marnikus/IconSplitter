// StockUploadMadeWithAi.tsx — the checkbox "Created with AI" (2026-12-23, user:
// "add checkbox for submitting - created with AI or not"): on each row, and for
// the checked rows in the bar. Ticked is the rule; unticked = made by hand, and
// Adobe submit then leaves Adobe's own AI box off for that file.

import { markOf } from "../lib/stockupload/handmade";
import { useHandmadeMarks, useIsHandmade } from "./handmadestore";

const WHAT = "Adobe submit ticks Adobe’s box “Created using generative AI tools” for files with this mark. Untick it for a file made by hand";

export default function StockUploadMadeWithAi({ id, name, onChange }: { id: string; name: string; onChange: (ai: boolean) => void }) {
  const byHand = useIsHandmade(id);
  return (
    <label className="stock-ai" data-byhand={byHand} title={WHAT}>
      <input type="checkbox" data-testid={`stock-ai-${id}`} aria-label={`${name}: created with AI`} checked={!byHand} onChange={(e) => onChange(e.target.checked)} />
      <span>Created with AI{byHand && <b>made by hand</b>}</span>
    </label>
  );
}

/** The same for all checked rows at once; half ticked = some of them were made by hand. */
export function MadeWithAiChecked({ ids, onChange }: { ids: readonly string[]; onChange: (ai: boolean) => void }) {
  const marks = useHandmadeMarks();
  const byHand = ids.filter((id) => markOf(marks, id) !== null).length;
  return (
    <label className="svg-chip stock-ai" title={ids.length === 0 ? "Select icons first" : `${WHAT}. This one sets it for the ${ids.length} selected`}>
      <input type="checkbox" data-testid="stock-ai-checked" disabled={ids.length === 0} checked={ids.length > 0 && byHand === 0}
        ref={(el) => { if (el) el.indeterminate = byHand > 0 && byHand < ids.length; }} onChange={(e) => onChange(e.target.checked)} />
      <span>Created with AI</span>
    </label>
  );
}
