// PerfPoint.tsx — the moment under the mouse in one row: the line, the points and their numbers (2026-12-25, design:
// Figma "Mouse over the graph").
import type { GraphLine, Series } from "./PerfGraph";
import { HEIGHT, xOf, yOf } from "./graphscale";
import { usePointedAt } from "./hoverstore";
import { valueText, type Unit } from "./measures";

const OVER = 90;
/** The job nearest to the mouse counts when it is this close (a share of the shown time). */
const NEAR = 0.012;

const valueAt = (points: Series, at: number, step: number): number | null => points.find(([t]) => at >= t && at < t + step)?.[1] ?? null;
function nearest(dots: Series, at: number, span: number): readonly [number, number | null] | undefined {
  const near = dots.filter(([t]) => Math.abs(t - at) <= span * NEAR);
  return near.sort((a, b) => Math.abs(a[0] - at) - Math.abs(b[0] - at))[0];
}

interface Props { from: number; to: number; step: number; max: number; lines: readonly GraphLine[]; dots?: Series; unit: Unit; limit?: number }

export default function PerfPoint({ from, to, step, max, lines, dots, unit, limit }: Props) {
  const at = usePointedAt();
  if (at === null) return null;
  const dot = dots === undefined ? undefined : nearest(dots, at, to - from);
  const found = dot === undefined ? lines.map((l) => ({ tone: l.tone, value: valueAt(l.points, at, step) })) : [{ tone: "app" as const, value: dot[1] }];
  const shown = found.filter((f): f is { tone: "app" | "pc"; value: number } => f.value !== null), x = xOf(at, from, to);
  return <div className="perf-point" style={{ left: `${x}%` }}>
    {dot === undefined && shown.map((f) => <i key={f.tone} className={`is-${f.tone}`} style={{ top: `${(yOf(f.value, max) / HEIGHT) * 100}%` }} />)}
    {shown.length > 0 && <span className={x > 82 ? "is-left" : ""}>
      {shown.map((f) => <b key={f.tone} className={limit !== undefined && f.tone === "pc" && f.value >= OVER ? "is-over" : ""}>{shown.length > 1 && <em className={`is-${f.tone}`} />}{valueText(f.value, unit)}</b>)}
    </span>}
  </div>;
}
