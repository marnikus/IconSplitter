import type { CountsResult } from "../adobeweb/counts.mjs";
import type { ShutterOptions } from "./flow.mjs";
import type { ShutterPage } from "./page.mjs";
export interface ShutterCountsWant { job: "shutter-counts"; vision: boolean }
export function runShutterCounts(page: ShutterPage, want: unknown, options?: ShutterOptions): Promise<CountsResult>;
