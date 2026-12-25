// PerfAxis.tsx — the time over the graphs of the performance popup, the app's updates on it, and the moment under the
// mouse with the job that ran then (2026-12-25, design: Figma "Mouse over the graph").
import type { PerfHistory } from "./client";
import { ticksOf, xOf } from "./graphscale";
import { usePointedAt } from "./hoverstore";
import { dayText, dateText, momentText } from "./when";

const DAY = 86_400_000;

function Pointed({ data }: { data: PerfHistory }) {
  const at = usePointedAt(), { from, to, step, rows, columns } = data.history;
  if (at === null) return null;
  const doing = rows.find((r) => at >= Number(r[0]) && at < Number(r[0]) + step)?.[columns.indexOf("doing")];
  const x = xOf(at, from, to), when = step >= DAY ? `${dayText(at)} ${dateText(at).split(" ")[1]}, whole day` : momentText(at);
  return <span className="perf-moment" data-testid="perf-moment" style={{ left: `${x}%`, transform: `translateX(-${x}%)` }}><b>{when}</b>{doing ? <small>{doing} was running</small> : null}</span>;
}

export default function PerfAxis({ data, mark }: { data: PerfHistory; mark: number | null }) {
  const { from, to } = data.history;
  return <div className="perf-row perf-axis">
    <span className="perf-axis-name">App updates</span>
    <div className="perf-plot perf-axis-time">
      {ticksOf(from, to).map((t) => <span key={t.at} className="perf-tick" style={{ left: `${xOf(t.at, from, to)}%` }}>{t.label}</span>)}
      {data.updates.filter((u) => u.at >= from && u.at <= to).map((u) => <i key={u.at} className={u.at === mark ? "is-chosen" : ""} style={{ left: `${xOf(u.at, from, to)}%` }} title={`${momentText(u.at)}, ${u.title}`} />)}
      <Pointed data={data} />
    </div>
    <span className="perf-before">Before</span><span className="perf-after">After</span><span className="perf-chip-head">Change</span>
  </div>;
}
