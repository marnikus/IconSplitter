import type { CountsProgress, CountsResult, CountsWant } from "./counts.mjs";
import type { DeclinedProgress, DeclinedResult, DeclinedWant } from "./declined.mjs";
import type { AdobeProgress, AdobeResult, AdobeWant } from "./flow.mjs";
import type { AdobePage } from "./page.mjs";
export type AdobeOpen = () => Promise<
  | { ok: true; page: AdobePage; close: () => void; closed?: () => boolean; keep?: () => Promise<unknown> }
  | { ok: false; code: string; reason: string }
>;
interface RunOf<Job, Progress, Result> { runId: string; job: Job; state: "running" | "ended"; progress: Progress | null; result: Result | null; at: number }
export type AdobeRunView = RunOf<"submit", AdobeProgress, AdobeResult>;
export type DeclinedRunView = RunOf<"declined", DeclinedProgress, DeclinedResult>;
export type CountsRunView = RunOf<"counts", CountsProgress, CountsResult>;
export interface AdobeRuns {
  busy(): boolean;
  /** Working, or ended less than a minute ago. */
  holds(): boolean; look(runId: string): AdobeRunView | DeclinedRunView | CountsRunView | null; cancel(runId: string): boolean; close(): boolean;
  start(want: AdobeWant | DeclinedWant | CountsWant): { ok: true; runId: string; finished: Promise<AdobeResult | DeclinedResult | CountsResult> } | { ok: false; code: string; reason: string; runId: string };
}
export function createAdobeRuns(deps: { open: AdobeOpen; timing?: Record<string, number>; now?: () => number }): AdobeRuns;
