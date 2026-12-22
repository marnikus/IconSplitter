import type { AdobeProgress, AdobeResult, AdobeWant } from "./flow.mjs";
import type { AdobePage } from "./page.mjs";
export type AdobeOpen = () => Promise<
  | { ok: true; page: AdobePage; close: () => void; closed?: () => boolean; keep?: () => Promise<unknown> }
  | { ok: false; code: string; reason: string }
>;
export interface AdobeRunView { runId: string; state: "running" | "ended"; progress: AdobeProgress | null; result: AdobeResult | null; at: number }
export interface AdobeRuns {
  busy(): boolean;
  /** Working, or ended less than a minute ago. */
  holds(): boolean; look(runId: string): AdobeRunView | null; cancel(runId: string): boolean; close(): boolean;
  start(want: AdobeWant): { ok: true; runId: string; finished: Promise<AdobeResult> } | { ok: false; code: string; reason: string; runId: string };
}
export function createAdobeRuns(deps: { open: AdobeOpen; timing?: Record<string, number>; now?: () => number }): AdobeRuns;
