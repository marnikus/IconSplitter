import type { CreativeFlags, CreativeState } from "./fakestate.mjs";
type Api = Pick<CreativeState, "tags" | "file" | "save" | "publish"> extends infer T ? { [K in keyof T]: T[K] extends (...args: infer A) => infer R ? (...args: A) => Promise<R> : never } : never;
export function fakeCreative(win: Window, setup: { html: string; flags: CreativeFlags; api: Api & { note: (what: string) => void } }): { open(): void };
