import type { CountsProgress, CountsResult } from "../adobeweb/counts.mjs";
import type { RunDeps, RunOf, StockRuns } from "../webdriver/runs.mjs";
import type { ShutterCountsWant } from "./counts.mjs";
import type { ShutterProgress, ShutterResult, ShutterWant } from "./flow.mjs";
import type { ShutterPage } from "./page.mjs";
export type ShutterRunView = RunOf<"shutterstock", ShutterProgress, ShutterResult>;
export type ShutterCountsView = RunOf<"shutter-counts", CountsProgress, CountsResult>;
export function createShutterRuns(deps: RunDeps<ShutterPage>): StockRuns<ShutterWant, ShutterRunView, ShutterResult> & StockRuns<ShutterCountsWant, ShutterCountsView, CountsResult>;
