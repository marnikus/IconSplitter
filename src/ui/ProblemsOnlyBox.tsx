// ProblemsOnlyBox.tsx — the "⚠ Problems only" filter checkbox of Upload and the builder's Final artboards (2026-12-29,
// user: "add option not sort by problems first but as checkbox display - problem items only"). Ticked, the list shows
// only the rows the tab's own Problems-first rule finds a problem in; the rule stays in the tab
// (stockupload/problems.ts, lib/svgBuilder/artboardfilter.ts `artboardProblem`). Handle: `<testid>`. The box is ui/OnlyBox.
import OnlyBox, { type OnlyBoxProps } from "./OnlyBox";

export default function ProblemsOnlyBox(p: OnlyBoxProps) {
  return <OnlyBox {...p} label="Problems" text="⚠ Problems only" title="Show only the rows with a warning — the same rows Problems first puts on top" />;
}
