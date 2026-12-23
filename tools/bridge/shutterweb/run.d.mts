import type { RunDeps, RunOf, StockRuns } from "../webdriver/runs.mjs";
import type { ShutterProgress, ShutterResult, ShutterWant } from "./flow.mjs";
import type { ShutterPage } from "./page.mjs";
export type ShutterRunView = RunOf<"shutterstock", ShutterProgress, ShutterResult>;
export function createShutterRuns(deps: RunDeps<ShutterPage>): StockRuns<ShutterWant, ShutterRunView, ShutterResult>;
