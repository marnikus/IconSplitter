export interface WaitOptions { pollMs: number; calmReads: number; signal?: AbortSignal }
export const PERSON_MS: number;
export class StopRun extends Error { constructor(code: string, reason: string); code: string }
export function sleep(ms: number, signal?: AbortSignal): Promise<void>;
export function checkCancel(o: { signal?: AbortSignal }): void;
export function until<T>(read: () => Promise<T | null>, test: (value: T) => unknown, ms: number, o: WaitOptions): Promise<T | null>;
export function untilCalm<T>(read: () => Promise<T | null>, test: (value: T) => boolean, ms: number, o: WaitOptions): Promise<T | null>;
