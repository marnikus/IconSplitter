// PerfTable.tsx — the rows of the performance popup in their order (2026-12-25): the app alone, its jobs, the whole PC.
// User: "isolate the app's performance to know how the app overloads the system, then the full PC".
import { useMemo, type PointerEvent, type ReactNode } from "react";
import type { PerfHistory } from "./client";
import { pointAt } from "./hoverstore";
import { APP_ROWS, JOB_ROWS, PC_ROWS, valueText, type PcRow } from "./measures";
import type { PerfView } from "./pagemeter";
import PerfAxis from "./PerfAxis";
import { seriesOf } from "./PerfGraph";
import PerfRow, { type Meter, type Span } from "./PerfRow";
import { lastText } from "./when";

interface Props { data: PerfHistory; view: PerfView; mark: number | null }
const LIMIT = 90;

function Group({ tone, title, hint, now, children }: { tone: "app" | "pc"; title: string; hint: string; now: string; children: ReactNode }) {
  return <section aria-label={title}>
    <header className={`perf-group is-${tone}`}><div><strong>{title}</strong><small>{hint}</small><span>{now}</span></div></header>
    {children}
  </section>;
}

function AppGroup({ data, view, span }: Props & { span: Span }) {
  const now = { appCpu: view.live?.app.cpu, appGpu: view.live?.app.gpu, appGmem: view.live?.app.gmem, appRam: view.live?.app.ram, freeze: view.live === null ? null : view.freeze, click: view.click };
  const lines = useMemo(() => new Map(APP_ROWS.map((r) => [r.key, [{ tone: "app" as const, points: seriesOf(data.history, r.key) }]])), [data]);
  return <Group tone="app" title="Only the app" hint="tab, helper and robots" now="Now">
    {APP_ROWS.map((r) => <PerfRow key={r.key} id={r.key} name={r.name} hint={r.hint} unit={r.unit} value={now[r.key] ?? null} span={span} lines={lines.get(r.key)} judged
      max={r.key === "appGpu" ? 100 : undefined} meter={r.unit === "percent" ? { app: now[r.key] ?? null, whole: null, max: 100 } : undefined}
      before={data.compare?.before?.[r.key]} after={data.compare?.after?.[r.key]} />)}
  </Group>;
}

function JobGroup({ data, span }: Props & { span: Span }) {
  const dots = useMemo(() => new Map(JOB_ROWS.map((name) => [name, data.jobs.filter((j) => j.name === name).map((j) => [j.at, j.seconds] as const)])), [data]);
  return <Group tone="app" title="Jobs of the app" hint="time for 100 icons" now="Last time">
    {JOB_ROWS.map((name) => { const last = data.lastJobs[name], both = data.compare?.jobs[name];
      return <PerfRow key={name} id={name.toLowerCase().split(" ").join("-")} name={name} hint={last === undefined ? "not done yet with 10 icons or more" : `${lastText(last.at)}, ${last.items} icons`} unit="seconds"
        value={last?.seconds ?? null} span={span} dots={dots.get(name)} before={both?.before} after={both?.after} judged />; })}
  </Group>;
}

/** "12% app, 22% other, 64 °C" */
function pcHint(row: PcRow, view: PerfView): string {
  const live = view.live;
  if (live === null) return "";
  if (row.key === "disk") return live.diskBytes === null ? "" : `${(live.diskBytes / 1e6).toFixed(1)} MB each second`;
  const whole = live[row.key], app = live.app[row.key], parts = whole === null || app === null ? [] : [`${valueText(app, row.unit)} app`, `${valueText(Math.max(0, whole - app), row.unit)} other`];
  return [...parts, ...(row.key === "gpu" && live.temp !== null ? [`${live.temp} °C`] : [])].join(", ");
}

/** Where the row's scale ends: 100 %, or all the memory there is. */
function pcMax(row: PcRow, { totals }: PerfView): number | undefined {
  return row.unit === "percent" ? 100 : totals[row.key === "gmem" ? "gmem" : "ram"] ?? undefined;
}

/** The app's part and the whole, now. */
function pcMeter({ key }: PcRow, { live }: PerfView, max: number | undefined): Meter {
  return { app: live === null || key === "disk" ? null : live.app[key], whole: live === null ? null : live[key], max: max ?? 100 };
}

function PcMeasure({ row, data, view, span }: Props & { span: Span; row: PcRow }) {
  const { key, app, unit } = row, max = pcMax(row, view), meter = pcMeter(row, view, max);
  const lines = useMemo(() => [{ tone: "pc" as const, points: seriesOf(data.history, key) }, ...(app === null ? [] : [{ tone: "app" as const, points: seriesOf(data.history, app) }])], [data, key, app]);
  const over = useMemo(() => data.overloads.filter((o) => o.part === key), [data, key]);
  return <PerfRow id={key} name={row.name} hint={pcHint(row, view)} unit={unit} value={meter.whole} span={span} lines={lines} judged={false} max={max}
    limit={key === "cpu" || key === "gpu" ? LIMIT : undefined} over={over} meter={meter} before={data.compare?.before?.[key]} after={data.compare?.after?.[key]} />;
}

function PcGroup(p: Props & { span: Span }) {
  return <Group tone="pc" title="Whole PC" hint="the app and all other programs" now="Now">{PC_ROWS.map((r) => <PcMeasure key={r.key} row={r} {...p} />)}</Group>;
}

/** The moment under the mouse, when it is over the graphs' column. */
function pointed(e: PointerEvent<HTMLElement>, { from, to }: Span): void {
  const box = e.currentTarget.querySelector(".perf-axis-time")?.getBoundingClientRect();
  if (box === undefined || box.width === 0 || e.clientX < box.left || e.clientX > box.right) return pointAt(null);
  pointAt(from + ((e.clientX - box.left) / box.width) * (to - from));
}

export default function PerfTable(p: Props) {
  const { from, to, step } = p.data.history, span = { from, to, step, mark: p.mark };
  return <div className="perf-table" data-testid="perf-table" onPointerMove={(e) => pointed(e, span)} onPointerLeave={() => pointAt(null)}>
    <PerfAxis data={p.data} mark={p.mark} />
    <AppGroup {...p} span={span} /><JobGroup {...p} span={span} /><PcGroup {...p} span={span} />
  </div>;
}
