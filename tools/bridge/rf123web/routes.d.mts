import type { Rf123CountsWant } from "./counts.mjs";
import type { Rf123Want } from "./flow.mjs";
export { rf123WebHealth } from "./browser.mjs";
export function rf123WebBusy(): boolean;
export function parseStart(text: unknown): { ok: true; want: Rf123Want } | { ok: false; reason: string };
export function parseCounts(): { ok: true; want: Rf123CountsWant };
export function handleRf123Web(req: any, res: any, url: string, tools: { readBody: any; json: any }): any;
