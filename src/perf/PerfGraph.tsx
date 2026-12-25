// PerfGraph.tsx — one row's graph of the performance popup (2026-12-25, design: Figma "Performance popup"): lines for
// what is measured every minute, dots for jobs, the overloads in red. Drawn once per answer; the mouse redraws PerfPoint only.
import { memo } from "react";
import type { PerfHistory, PerfOverload } from "./client";
import { HEIGHT, linesOf, ticksOf, xOf, yOf } from "./graphscale";

export type Series = ReadonlyArray<readonly [number, number | null]>;
export interface GraphLine { tone: "app" | "pc"; points: Series }

export function seriesOf({ columns, rows }: PerfHistory["history"], key: string): Series {
  const c = columns.indexOf(key);
  return rows.map((r) => [Number(r[0]), c < 0 || typeof r[c] !== "number" ? null : (r[c] as number)] as const);
}

const pathOf = (line: ReadonlyArray<readonly [number, number]>): string => (line.length === 1 ? `M${line[0][0]} ${line[0][1]}h0.05` : `M${line.map((p) => p.join(" ")).join("L")}`);
const areaOf = (line: ReadonlyArray<readonly [number, number]>): string => (line.length < 2 ? "" : `${pathOf(line)}L${line[line.length - 1][0]} ${HEIGHT}L${line[0][0]} ${HEIGHT}Z`);

interface Props { from: number; to: number; step: number; max: number; lines: readonly GraphLine[]; dots?: Series; limit?: number; over?: readonly PerfOverload[]; mark: number | null; name: string }

function PerfGraph({ from, to, step, max, lines, dots, limit, over = [], mark, name }: Props) {
  const drawn = lines.map((l) => ({ tone: l.tone, parts: linesOf(l.points, { from, to, step, max }) }));
  const x = (at: number) => Math.max(0, Math.min(100, xOf(at, from, to)));
  return <svg className="perf-graph" viewBox={`0 0 100 ${HEIGHT}`} preserveAspectRatio="none" role="img" aria-label={name}>
    {ticksOf(from, to).map((t) => <path key={t.at} className="perf-grid" d={`M${xOf(t.at, from, to)} 0V${HEIGHT}`} />)}
    <path className="perf-zero" d={`M0 ${HEIGHT - 0.5}H100`} />
    {over.map((o) => <rect key={o.from} className="perf-over" x={x(o.from)} width={Math.max(0.3, x(o.to) - x(o.from))} y="0" height={HEIGHT} />)}
    {limit !== undefined && <path className="perf-limit" d={`M0 ${yOf(limit, max)}H100`} />}
    {drawn.map(({ tone, parts }) => <g key={tone} className={`is-${tone}`}><path className="perf-area" d={parts.map(areaOf).join("")} /><path className="perf-line" d={parts.map(pathOf).join("")} /></g>)}
    {dots !== undefined && <path className="perf-dots" d={dots.map(([at, v]) => (v === null ? "" : `M${xOf(at, from, to)} ${yOf(v, max)}h0`)).join("")} />}
    {mark !== null && mark >= from && mark <= to && <path className="perf-mark" d={`M${xOf(mark, from, to)} 0V${HEIGHT}`} />}
  </svg>;
}

export default memo(PerfGraph);
