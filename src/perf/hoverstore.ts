// perf/hoverstore.ts — the moment under the mouse, shared by the graphs of all rows (2026-12-25). A store of its own, so
// a moving mouse redraws only the thin line and its numbers, never the graphs.
import { useSyncExternalStore } from "react";

let at: number | null = null;
const listeners = new Set<() => void>();

export function pointAt(next: number | null): void {
  if (next === at) return;
  at = next;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void): (() => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const usePointedAt = (): number | null => useSyncExternalStore(subscribe, () => at);
