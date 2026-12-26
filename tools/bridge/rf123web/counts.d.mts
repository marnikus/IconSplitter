import type { CountsResult } from "../adobeweb/counts.mjs";
import type { Rf123Options } from "./flow.mjs";
import type { Rf123Page } from "./page.mjs";
export interface Rf123CountsWant { job: "rf123-counts" }
export function runRf123Counts(page: Rf123Page, want: unknown, options?: Rf123Options): Promise<CountsResult>;
