// SvgStatus.tsx — Generate SVG's status line (split out of SvgPanel.tsx 2026-12-28).
import { memo } from "react";
import { costText } from "../lib/svgusage";
import type { SvgGenApi } from "./useSvgGen";

/** One honest status line: totals, provider and the run's progress. */
export default memo(function SvgStatus({ database, rootName, totals, done, total, provider, keySet, running }: {
  database: boolean; rootName: string; totals: SvgGenApi["totals"]; done: number; total: number; provider: string; keySet: boolean; running: boolean;
}) {
  if (database) return <footer className="svg-statusbar" data-testid="svg-statusbar"><span>{rootName} · {total} icons · new ones are made on 📁 Folders</span></footer>;
  return (
    <footer className="svg-statusbar" data-testid="svg-statusbar">
      <div className="svg-status-group">
        <span>{rootName === "" ? "No folder picked yet" : `Root ${rootName}`}</span>
        <span data-testid="svg-status-totals">visible usage {totals.tokens ?? "—"} tokens · {costText({ reported: totals.cost, estimated: totals.estimated })}</span>
        <span data-testid="svg-status-progress">{done} / {total} generated</span>
      </div>
      <div className="svg-status-group">
        <span>{provider}</span>
        <span>{keySet ? "key stored locally" : "no API key"}</span>
        {running && <span className="running" data-testid="svg-status-running">generation in flight</span>}
      </div>
    </footer>
  );
});
