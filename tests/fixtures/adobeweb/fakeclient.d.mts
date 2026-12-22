import type { FakeFlags } from "./fakestate.mjs";
export interface FakeApi {
  load(page: number): unknown; save(files: unknown[]): unknown; submit(ids: string[]): unknown; flags: FakeFlags;
}
export function fakeAdobe(win: Window, api: FakeApi): { open(page: number): Promise<void>; answerHuman(): void; state: { dialog: { step: string } | null; files: Array<Record<string, unknown>> } };
