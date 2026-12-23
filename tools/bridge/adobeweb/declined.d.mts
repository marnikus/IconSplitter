import type { AdobeDeclinedPage } from "./page.mjs";
export interface DeclinedWant { job: "declined"; count: number }
export interface DeclinedRead { id: string; name: string; /** ISO; null = not known. */ date: string | null; /** Adobe's number of the reason. */ cause: number | null; label: string }
export interface DeclinedProgress { phase: string; page: number; total: number; checked: number }
export interface DeclinedDone {
  checked: number; /** Files in the tab, Adobe's own count. */ total: number | null; /** Pressed, but Adobe gave no reason. */ unread: number; steps: string[]; files: DeclinedRead[];
}
export type DeclinedResult = ({ ok: true } & DeclinedDone) | ({ ok: false; code: string; reason: string } & DeclinedDone);
export function runAdobeDeclined(
  page: AdobeDeclinedPage, want: { count: number }, options?: { signal?: AbortSignal; onProgress?: (p: DeclinedProgress) => void; [timing: string]: unknown },
): Promise<DeclinedResult>;
