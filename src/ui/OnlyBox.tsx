// OnlyBox.tsx — a filter checkbox beside a list's Sort: ticked, only some rows are listed (2026-12-29 "⚠ Problems only",
// ui/ProblemsOnlyBox.tsx; 2026-12-30 "↻ Changed only", user: "add filter by status - changed"). The rule stays in the tab.
// Handle: `<testid>`.
export interface OnlyBoxProps { testid: string; checked: boolean; onChange: (on: boolean) => void }

export default function OnlyBox(p: OnlyBoxProps & { label: string; text: string; title: string }) {
  return (
    <label className="svg-field problems-only" title={p.title}>
      <span className="svg-label">{p.label}</span>
      <span className="problems-only-box">
        <input type="checkbox" data-testid={p.testid} checked={p.checked} onChange={(e) => p.onChange(e.target.checked)} />
        {p.text}
      </span>
    </label>
  );
}

/** "↻ Changed only" (docs/current/sor/list-changed-filter.md): the rows edited after they were last saved to the database. */
export function ChangedOnlyBox(p: OnlyBoxProps & { title: string }) {
  return <OnlyBox {...p} label="Changed" text="↻ Changed only" />;
}
