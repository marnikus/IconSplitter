// PerfDialog.tsx — the performance popup (2026-12-25, docs/current/sor/performance.md; design: Figma "Performance
// popup"). User: "a popup that shows how overloaded the system was, CPU and GPU … a graph, to understand if some changes
// make it weaker or stronger … isolate the app's performance, then the full PC".
import { useEffect, useSyncExternalStore } from "react";
import { nowAnswer, updateAnswer, weekAnswer, type Answer } from "./answers";
import type { PerfHistory } from "./client";
import { appMeter, type PerfView } from "./pagemeter";
import PerfTable from "./PerfTable";
import { RANGES, usePerfHistory, type PerfPopup } from "./usePerfHistory";
import { momentText, yearText } from "./when";

const ICONS: Record<Answer["tone"], string> = { good: "✓", bad: "!", warn: "!", plain: "–" };

function AnswerBox({ id, label, answer }: { id: string; label: string; answer: Answer }) {
  return <div className="perf-answer" data-testid={`perf-answer-${id}`}><small>{label}</small>
    <strong><i className={`is-${answer.tone}`} aria-hidden="true">{ICONS[answer.tone]}</i>{answer.title}</strong><p>{answer.text}</p></div>;
}

function Since({ data: { paused, since } }: { data: PerfHistory }) {
  const text = since === null ? "Measuring starts now" : `Measuring since ${yearText(since)}`;
  return <span className={`perf-since${paused ? " is-paused" : ""}`} data-testid="perf-since">{paused ? "Paused" : text}</span>;
}

function Head({ popup, onClose }: { popup: PerfPopup; onClose: () => void }) {
  const { data } = popup, paused = data?.paused === true;
  return <header className="perf-head">
    <h2>Performance</h2><small>How hard the app works, and what it does to this PC</small>
    {data !== null && <Since data={data} />}
    <button type="button" data-testid="perf-pause" disabled={data === null} onClick={() => { void popup.pause(); }}
      title={paused ? "Measure again" : "Stop measuring until you press Resume. The numbers so far are kept."}><i aria-hidden="true">{paused ? "▶" : "❚❚"}</i>{paused ? "Resume" : "Pause"}</button>
    <button type="button" data-testid="perf-close" aria-label="Close" onClick={onClose}>✕</button>
  </header>;
}

function Controls({ popup, mark }: { popup: PerfPopup; mark: number | null }) {
  const { choice, choose, data } = popup;
  return <div className="perf-controls">
    <label title="Leave out the time when the app was open but nobody worked in it and no job ran"><input type="checkbox" data-testid="perf-used" checked={choice.used} onChange={(e) => choose({ used: e.target.checked })} />Only while I use the app</label>
    <div className="perf-ranges" role="group" aria-label="Shown time">{RANGES.map((r) => <button key={r.name} type="button" aria-pressed={choice.hours === r.hours} data-testid={`perf-range-${r.hours ?? "all"}`} onClick={() => choose({ hours: r.hours })}>{r.name}</button>)}</div>
    <span className="perf-legend"><i className="is-app" />Only the app<i className="is-pc" />Whole PC<i className="is-over" />Overloaded, over 90%</span>
    <select data-testid="perf-update" aria-label="Compare before and after this update of the app" title="Compare before and after this update of the app" value={mark ?? ""} disabled={mark === null}
      onChange={(e) => choose({ mark: Number(e.target.value) })}>
      {mark === null && <option value="">No update yet</option>}
      {data?.updates.map((u) => <option key={u.at} value={u.at}>{momentText(u.at)}, {u.title}</option>)}
    </select>
  </div>;
}

function Body({ data, view, mark }: { data: PerfHistory; view: PerfView; mark: number | null }) {
  return <>
    <div className="perf-scroll"><PerfTable data={data} view={view} mark={mark} /></div>
    <p className="perf-foot">Chrome uses the graphics card for all tabs together, so the app’s graphics rows count only while the app is in front. Before and after are averages over the same number of minutes. Same means less than 5% apart. Jobs count from 10 icons on.</p>
  </>;
}

function Answers({ data, view }: { data: PerfHistory | null; view: PerfView }) {
  return <div className="perf-answers">
    <AnswerBox id="now" label="The app right now" answer={nowAnswer(view.status, view.live?.app ?? null)} />
    <AnswerBox id="update" label="The app after the chosen update" answer={updateAnswer(data?.compare ?? null)} />
    <AnswerBox id="week" label="Whole PC, last 7 days" answer={weekAnswer(data?.week ?? [])} />
  </div>;
}

export default function PerfDialog({ onClose }: { onClose: () => void }) {
  const popup = usePerfHistory(), view = useSyncExternalStore(appMeter.subscribe, appMeter.view), { data, problem } = popup;
  const mark = data?.compare?.mark ?? null;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return <div className="svg-backdrop library-layer" data-testid="perf-dialog" onClick={onClose}>
    <section className="perf-popup" role="dialog" aria-modal="true" aria-label="Performance" onClick={(e) => e.stopPropagation()}>
      <Head popup={popup} onClose={onClose} />
      {problem !== "" && <p className="perf-problem" role="status" data-testid="perf-problem">The numbers could not be read — {problem}</p>}
      <Answers data={data} view={view} />
      <Controls popup={popup} mark={mark} />
      {data === null ? <p className="perf-foot">{problem === "" ? "Reading the numbers…" : ""}</p> : <Body data={data} view={view} mark={mark} />}
    </section>
  </div>;
}
