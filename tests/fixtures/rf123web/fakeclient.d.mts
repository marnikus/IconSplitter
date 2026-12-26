import type { Rf123Flags } from "./fakestate.mjs";
export const PAGES: string[];
export function fakeRf123(win: unknown, server: { flags: Rf123Flags; pages: Record<string, string>; [call: string]: unknown }): { open(): Promise<void> };
