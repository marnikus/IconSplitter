import type { RunDeps, RunOf, StockRuns } from "../webdriver/runs.mjs";
import type { Rf123Progress, Rf123Result, Rf123Want } from "./flow.mjs";
import type { Rf123Page } from "./page.mjs";
export type Rf123RunView = RunOf<"123rf", Rf123Progress, Rf123Result>;
export function createRf123Runs(deps: RunDeps<Rf123Page>): StockRuns<Rf123Want, Rf123RunView, Rf123Result>;
