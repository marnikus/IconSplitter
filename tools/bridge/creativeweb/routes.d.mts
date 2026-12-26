import type { CreativeWant } from "./flow.mjs";
export { creativeWebHealth } from "./browser.mjs";
export function creativeWebBusy(): boolean;
export function parseStart(text: unknown, pathOf?: (token: unknown) => string | null): { ok: true; want: CreativeWant } | { ok: false; reason: string };
export function handleCreativeWeb(req: any, res: any, url: string, tools: { readBody: any; readBinaryBody: any; json: any; maxFile: number }): any;
