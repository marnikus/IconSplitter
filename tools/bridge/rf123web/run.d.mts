import type { CountsProgress, CountsResult } from "../adobeweb/counts.mjs";
import type { RunDeps, RunOf, StockRuns } from "../webdriver/runs.mjs";
import type { Rf123CountsWant } from "./counts.mjs";
import type { Rf123Progress, Rf123Result, Rf123Want } from "./flow.mjs";
import type { Rf123Page } from "./page.mjs";
export type Rf123RunView = RunOf<"123rf", Rf123Progress, Rf123Result>;
export type Rf123CountsView = RunOf<"rf123-counts", CountsProgress, CountsResult>;
export function createRf123Runs(deps: RunDeps<Rf123Page>): StockRuns<Rf123Want, Rf123RunView, Rf123Result> & StockRuns<Rf123CountsWant, Rf123CountsView, CountsResult>;
