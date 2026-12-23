import type { AdobePage } from "./page.mjs";
export interface CountsWant { job: "counts" }
export interface CountsProgress { phase: string }
export interface CountsDone { /** null = not read. */ inReview: number | null; inNew: number | null; /** Why this account may not submit now. */ blocked: "limit" | "payout" | null; steps: string[] }
export type CountsResult = ({ ok: true } & CountsDone) | ({ ok: false; code: string; reason: string } & CountsDone);
export function runAdobeCounts(
  page: AdobePage, want: unknown, options?: { signal?: AbortSignal; onProgress?: (p: CountsProgress) => void; [timing: string]: unknown },
): Promise<CountsResult>;
