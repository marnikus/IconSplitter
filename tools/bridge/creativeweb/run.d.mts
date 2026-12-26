import type { RunDeps, RunOf, StockRuns } from "../webdriver/runs.mjs";
import type { CreativeProgress, CreativeResult, CreativeWant } from "./flow.mjs";
import type { CreativePage } from "./page.mjs";
export type CreativeRunView = RunOf<"creative", CreativeProgress, CreativeResult>;
export function createCreativeRuns(deps: RunDeps<CreativePage> & { done?: () => void }): StockRuns<CreativeWant, CreativeRunView, CreativeResult>;
