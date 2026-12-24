import type { ShutterCountsWant } from "./counts.mjs";
import type { ShutterWant } from "./flow.mjs";
export { shutterWebHealth } from "./browser.mjs";
export function shutterWebBusy(): boolean;
export function parseStart(text: unknown): { ok: true; want: ShutterWant } | { ok: false; reason: string };
export function parseCounts(text: unknown): { ok: true; want: ShutterCountsWant } | { ok: false; reason: string };
export function handleShutterWeb(req: any, res: any, url: string, tools: { readBody: any; json: any }): any;
