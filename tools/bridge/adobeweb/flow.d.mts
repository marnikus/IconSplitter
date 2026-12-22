import type { AdobePage } from "./page.mjs";
export type AiAnswer = "yes" | "no" | "keep";
export interface AdobeWant {
  category: string; ai: AiAnswer; stopBeforeSubmit?: boolean;
  /** Files made by hand (names without extension and capitals): with ai "yes" they alone go without the box. */
  byHand?: string[];
}
export interface StuckFile { id: string; name: string; reason: string }
export interface AdobeProgress {
  phase: string; round: number; page: number; total: number | null; onPage: number; submitted: number; ready: number; shortened: number;
  stuck: number; name: string; tried: number | null;
}
export interface AdobeDone {
  submitted: number; shortened: number;
  /** How often the last Submit was pressed. */
  submits: number;
  /** Files ticked in the last pop-up of a run that stops before the last Submit. */
  tried: number | null;
  /** Files handed to Adobe that nobody could count afterwards. */
  unsure: number;
  stuck: StuckFile[];
  /** A test run: everything but the last Submit. */
  trial: boolean;
  /** Steps whose proof was read on the page, in order (signed-in … last-ready, last-sent, counted). */
  steps: string[];
  /** Files in tab New at the last look; null = not known. */
  inNew: number | null;
  /** Files declared as made by hand, read again after the save; null = nobody asked for it, or not got that far. */
  byHand: Array<{ id: string; name: string }> | null;
}
export type AdobeResult = ({ ok: true } & AdobeDone) | ({ ok: false; code: string; reason: string } & AdobeDone);
export interface AdobeOptions { signal?: AbortSignal; onProgress?: (p: AdobeProgress) => void; [timing: string]: unknown }
export function runAdobeSubmit(page: AdobePage, want: AdobeWant, options?: AdobeOptions): Promise<AdobeResult>;
