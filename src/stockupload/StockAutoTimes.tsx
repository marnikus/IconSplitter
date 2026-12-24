// StockAutoTimes.tsx — "upload only from … to …" in the settings of ⏱ Auto upload
// (autotimes.ts): a checkbox, two days with their times, and whether the hours count
// for the whole stretch or for each day of it.
import type { AutoDraft } from "./autodraft";
import { DAYS, type AutoTimes } from "./autotimes";

interface Props { draft: AutoDraft; edit: (patch: Partial<AutoDraft>) => void }
/** Monday first. */
const WEEK = [1, 2, 3, 4, 5, 6, 0];

function Moment({ name, day, time, change }: { name: "from" | "to"; day: number; time: string; change: (patch: Partial<AutoTimes>) => void }) {
  return (
    <>
      {name}{" "}
      <select className="svg-input stock-auto-day" data-testid={`stock-auto-${name}-day`} aria-label={`${name} day`} value={day}
        onChange={(e) => change(name === "from" ? { fromDay: Number(e.target.value) } : { toDay: Number(e.target.value) })}>
        {WEEK.map((d) => <option key={d} value={d}>{DAYS[d]}</option>)}
      </select>
      <input type="time" className="svg-input stock-auto-time" data-testid={`stock-auto-${name}-time`} aria-label={`${name} time`} value={time}
        onChange={(e) => change(name === "from" ? { from: e.target.value } : { to: e.target.value })} />{" "}
    </>
  );
}

export default function StockAutoTimes({ draft, edit }: Props) {
  const { limited, window: times } = draft;
  const change = (patch: Partial<AutoTimes>) => edit({ window: { ...times, ...patch } });
  return (
    <div className="stock-auto-hours" data-testid="stock-auto-hours">
      <label><input type="checkbox" data-testid="stock-auto-limited" checked={limited} onChange={(e) => edit({ limited: e.target.checked })} /> Upload only at these times</label>
      {limited && (
        <span>
          <Moment name="from" day={times.fromDay} time={times.from} change={change} />
          <Moment name="to" day={times.toDay} time={times.to} change={change} />
          <select className="svg-input stock-auto-factory" data-testid="stock-auto-daily" aria-label="Which hours" value={times.daily ? "daily" : "whole"} onChange={(e) => change({ daily: e.target.value === "daily" })}>
            <option value="whole">the whole time, day and night</option>
            <option value="daily">only between these hours, each day</option>
          </select>
        </span>
      )}
      {limited && <small className="svg-note">By this computer’s clock. Files uploaded before the end are still submitted after it.</small>}
    </div>
  );
}
