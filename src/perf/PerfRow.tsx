// PerfRow.tsx — one measure of the performance popup: its name and value now, its graph, before and after the update
// (2026-12-25, design: Figma "Performance popup").
import type { ReactNode } from "react";
import type { PerfOverload } from "./client";
import { niceMax } from "./graphscale";
import { changeOf, chipOf, valueText, type Unit } from "./measures";
import PerfGraph, { type GraphLine, type Series } from "./PerfGraph";
import PerfPoint from "./PerfPoint";

/** The shown time and the chosen update: the same for every row. */
export interface Span { from: number; to: number; step: number; mark: number | null }
export interface Meter { app: number | null; whole: number | null; max: number }

interface Props {
  id: string; name: string; hint: ReactNode; unit: Unit; value: number | null; span: Span;
  lines?: readonly GraphLine[]; dots?: Series; max?: number; limit?: number; over?: readonly PerfOverload[]; meter?: Meter;
  before: number | null | undefined; after: number | null | undefined; judged: boolean;
}

const NONE: readonly GraphLine[] = [];
const MARKS = { better: "▲ ", worse: "▼ ", same: "– ", plain: "" };

function MeterBar({ app, whole, max }: Meter) {
  const share = (v: number | null) => `${Math.max(0, Math.min(100, ((v ?? 0) / max) * 100))}%`;
  return <span className={`perf-meter${whole === null ? " is-app" : ""}`} aria-hidden="true">{whole !== null && <i className="is-pc" style={{ width: share(whole) }} />}<i className="is-app" style={{ width: share(app) }} /></span>;
}

function ChangeChip({ p }: { p: Props }) {
  const chip = chipOf(changeOf(p.before, p.after, p.unit), p.judged);
  if (chip === null) return <span className="perf-chip-none">–</span>;
  return <span className={`perf-chip is-${chip.tone}`} data-testid={`perf-change-${p.id}`}>{p.judged && <i aria-hidden="true">{MARKS[chip.tone]}</i>}{chip.text}</span>;
}

export default function PerfRow(p: Props) {
  const { from, to, step, mark } = p.span, lines = p.lines ?? NONE;
  const max = p.max ?? niceMax([...lines.flatMap((l) => l.points.map(([, v]) => v)), ...(p.dots ?? []).map(([, v]) => v)], p.unit);
  return <div className="perf-row" data-testid={`perf-row-${p.id}`}>
    <div className="perf-name"><strong>{p.name}</strong><small>{p.hint}</small></div>
    <div className="perf-value"><b data-testid={`perf-value-${p.id}`}>{valueText(p.value, p.unit)}</b>{p.meter !== undefined && p.value !== null && <MeterBar {...p.meter} />}</div>
    <div className="perf-scale"><span style={p.limit === undefined ? undefined : { top: "10%" }}>{valueText(p.limit ?? max, p.unit).replace(".0 ", " ")}</span><span>0</span></div>
    <div className="perf-plot">
      <PerfGraph from={from} to={to} step={step} mark={mark} max={max} lines={lines} dots={p.dots} limit={p.limit} over={p.over} name={`${p.name} over time`} />
      <PerfPoint from={from} to={to} step={step} max={max} lines={lines} dots={p.dots} unit={p.unit} limit={p.limit} />
    </div>
    <span className="perf-before">{valueText(p.before, p.unit)}</span><span className="perf-after">{valueText(p.after, p.unit)}</span>
    <ChangeChip p={p} />
  </div>;
}
