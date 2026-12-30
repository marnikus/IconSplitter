import type { Rf123Sent } from "./flow.mjs";
/** 123RF's words for a file that is not refused, only not finished. */
export function inWork(why: string): boolean;
export function missingOf(sent: Rf123Sent[], listed: string[]): string[];
