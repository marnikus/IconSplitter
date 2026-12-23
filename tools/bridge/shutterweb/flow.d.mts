import type { ShutterPage } from "./page.mjs";
export interface ShutterFile { name: string; description: string; keywords: string[] }
export interface ShutterWant { category: string; files: ShutterFile[]; stopBeforeSubmit?: boolean; vision?: boolean }
export interface ShutterProgress {
  phase: string; round: number; page: number; total: number | null; onPage: number; submitted: number; ready: number; filled: number;
  stuck: number; name: string; tried: number | null;
}
/** A pop-up the robot did not know; the person answered it. */
export interface AskedDialog { text: string; buttons: Array<{ text: string; handle: string }> }
export interface ShutterDone {
  submitted: number; filled: number; submits: number; tried: number | null; unsure: number; stuck: Array<{ id: string; name: string; reason: string }>;
  trial: boolean; steps: string[]; inNew: number | null; asked: AskedDialog[];
}
export type ShutterResult = ({ ok: true } & ShutterDone) | ({ ok: false; code: string; reason: string } & ShutterDone);
export interface ShutterOptions { signal?: AbortSignal; onProgress?: (p: ShutterProgress) => void; [timing: string]: unknown }
export function runShutterSubmit(page: ShutterPage, want: ShutterWant, options?: ShutterOptions): Promise<ShutterResult>;
