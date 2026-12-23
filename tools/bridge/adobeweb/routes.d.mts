import type { DeclinedWant } from "./declined.mjs";
import type { AdobeWant } from "./flow.mjs";
export { adobeWebHealth } from "./browser.mjs";
export function adobeWebBusy(): boolean;
export function parseStart(text: unknown): { ok: true; want: AdobeWant } | { ok: false; reason: string };
export function parseDeclined(text: unknown): { ok: true; want: DeclinedWant } | { ok: false; reason: string };
export function handleAdobeWeb(req: any, res: any, url: string, tools: { readBody: any; json: any }): any;
