// perf/usePerfHistory.ts — what the performance popup shows and how it is chosen (2026-12-25,
// docs/current/sor/performance.md): asked when it opens, when a choice changes, and once a
// minute while it is open (a long time, which the helper reads for longer, only every ten minutes).
import { useCallback, useEffect, useState } from "react";
import { perfHistory, setPerfPaused, type PerfHistory } from "./client";
import { appMeter } from "./pagemeter";

export const RANGES = [{ hours: 1, name: "1 hour" }, { hours: 24, name: "24 hours" }, { hours: 168, name: "7 days" }, { hours: 720, name: "30 days" }, { hours: null, name: "All" }] as const;
export interface PerfChoice { hours: number | null; used: boolean; mark: number | null }

const POINTS = 336; // 7 days: one point for half an hour
const AGAIN_MS = 60_000, LONG_AGAIN_MS = 600_000, LONG_HOURS = 168;
/** The popup opens as it was left (until the page is loaded again). */
let left: PerfChoice = { hours: 168, used: true, mark: null };

export interface PerfPopup {
  choice: PerfChoice; choose: (part: Partial<PerfChoice>) => void;
  data: PerfHistory | null; problem: string; pause: () => Promise<void>;
}

export function usePerfHistory(): PerfPopup {
  const [choice, setChoice] = useState(left), [data, setData] = useState<PerfHistory | null>(null), [problem, setProblem] = useState("");
  const [turn] = useState(() => ({ count: 0 }));
  const load = useCallback(async () => {
    const mine = ++turn.count, got = await perfHistory({ ...choice, points: POINTS });
    if (mine !== turn.count) return; // another choice was made meanwhile
    if (got.ok) setData(got.value);
    setProblem(got.ok ? "" : got.reason);
  }, [choice, turn]);
  useEffect(() => {
    void load();
    const timer = setInterval(() => { if (document.visibilityState === "visible") void load(); }, choice.hours === null || choice.hours > LONG_HOURS ? LONG_AGAIN_MS : AGAIN_MS);
    return () => { clearInterval(timer); turn.count++; };
  }, [load, choice.hours, turn]);
  useEffect(() => { appMeter.watch(true); return () => appMeter.watch(false); }, []);
  const choose = useCallback((part: Partial<PerfChoice>) => { left = { ...left, ...part }; setChoice(left); }, []);
  const pause = async () => {
    const got = await setPerfPaused(!(data?.paused ?? false));
    if (!got.ok) { setProblem(got.reason); return; }
    appMeter.turned();
    await load();
  };
  return { choice, choose, data, problem, pause };
}
