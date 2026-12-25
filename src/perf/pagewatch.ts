// perf/pagewatch.ts — the browser tells the page when it froze and how fast it answered (2026-12-25,
// docs/current/sor/performance.md). The browser measures both anyway; its observers call only when there is something
// (a task over 50 ms, an answer over 16 ms), so a calm page does no work for this at all.
import { pageWork } from "./pagework";

/** From the click (or key) to the picture that shows its change. */
const ANSWERS = new Set(["click", "keydown"]);
const FASTEST_MS = 16;

type Entry = { name: string; duration: number };

function observe(type: string, take: (entry: Entry) => void, extra: Record<string, number> = {}): () => void {
  try {
    const watcher = new PerformanceObserver((list) => { for (const entry of list.getEntries()) take(entry); });
    watcher.observe({ type, ...extra } as PerformanceObserverInit);
    return () => watcher.disconnect();
  } catch {
    return () => undefined; // a browser without this measure: the row stays empty
  }
}

export interface PageTurns {
  /** The page was shown or hidden. */
  turned: () => void;
  /** It closes or loads again; the browser's Back can bring it back. */
  left: () => void; back: () => void;
}

/** Starts watching; the returned function ends it. */
export function watchPage({ turned, left, back }: PageTurns): () => void {
  const touched = () => pageWork.touched(), quiet = { passive: true, capture: true } as const;
  const inputs = ["pointerdown", "keydown", "wheel"] as const;
  for (const name of inputs) window.addEventListener(name, touched, quiet);
  document.addEventListener("visibilitychange", turned);
  window.addEventListener("pagehide", left); window.addEventListener("pageshow", back);
  const ends = [
    observe("longtask", (e) => { if (document.visibilityState === "visible") pageWork.freeze(e.duration); }),
    observe("event", (e) => { if (ANSWERS.has(e.name)) pageWork.click(e.duration); }, { durationThreshold: FASTEST_MS }),
  ];
  return () => {
    for (const name of inputs) window.removeEventListener(name, touched, quiet);
    document.removeEventListener("visibilitychange", turned);
    window.removeEventListener("pagehide", left); window.removeEventListener("pageshow", back);
    for (const end of ends) end();
  };
}
