// ProblemsOnlyBox.tsx — the "⚠ Problems only" filter checkbox of Upload and the builder's Final artboards (2026-12-29,
// user: "add option not sort by problems first but as checkbox display - problem items only"). Ticked, the list shows
// only the rows the tab's own Problems-first rule finds a problem in; the rule stays in the tab
// (stockupload/problems.ts, lib/svgBuilder/artboardfilter.ts `artboardProblem`). Handle: `<testid>`.
export default function ProblemsOnlyBox({ testid, checked, onChange }: { testid: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="svg-field problems-only" title="Show only the rows with a warning — the same rows Problems first puts on top">
      <span className="svg-label">Problems</span>
      <span className="problems-only-box">
        <input type="checkbox" data-testid={testid} checked={checked} onChange={(e) => onChange(e.target.checked)} />
        ⚠ Problems only
      </span>
    </label>
  );
}
