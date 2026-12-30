export interface RunOf<Job, Progress, Result> {
  runId: string; job: Job; state: "running" | "ended"; result: Result | null; at: number;
  /** `waitUntil`: the run waits for the person, up to this time; null = it works. */
  progress: (Progress & { waitUntil: number | null }) | null;
}
export type OpenWindow<Page, Want = any> = (want?: Want) => Promise<
  | { ok: true; page: Page; close: () => void; /** false = that run needs another page. */ fits?: (want: Want) => boolean; closed?: () => boolean; keep?: () => Promise<unknown>; front?: () => Promise<unknown> }
  | { ok: false; code: string; reason: string }
>;
export interface StockRuns<Want, View, Result> {
  /** Brings the run's window to the front; false = there is none. */
  front(): Promise<boolean>;
  busy(): boolean;
  /** Working, or ended less than a minute ago. */
  holds(): boolean; look(runId: string): View | null; cancel(runId: string): boolean; close(): boolean;
  start(want: Want): { ok: true; runId: string; finished: Promise<Result> } | { ok: false; code: string; reason: string; runId: string };
}
export interface RunDeps<Page> { open: OpenWindow<Page>; timing?: Record<string, number>; now?: () => number }
