import type { FakeDeclined, FakeFlags } from "./fakestate.mjs";
export interface DeclinedApi { declined(page: number): unknown; reason(id: string): unknown; flags: FakeFlags }
export function fakeDeclined(win: Window, api: DeclinedApi): { open(page: number): Promise<void>; state: { files: FakeDeclined[]; picked: number } };
