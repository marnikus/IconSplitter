import type { FakeDeclined, FakeFlags } from "./fakestate.mjs";
export interface DeclinedApi { declined(page: number): unknown; reason(id: string): unknown; review?(page: number): unknown; flags: FakeFlags }
export function fakeDeclined(win: Window, api: DeclinedApi): { open(page: number, tab?: string): Promise<void>; state: { files: FakeDeclined[]; picked: number } };
