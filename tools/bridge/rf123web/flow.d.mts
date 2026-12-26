import type { AskedDialog } from "../shutterweb/flow.mjs";
import type { Rf123Page } from "./page.mjs";
/** One file the app sent to 123RF, and when. */
export interface Rf123Sent { name: string; at: number }
export interface Rf123Want { sent: Rf123Sent[]; stopBeforeSubmit?: boolean }
export interface Rf123Progress {
  phase: string; round: number; page: number; total: number | null; onPage: number; submitted: number; ready: number;
  /** Files 123RF took out of its FTP folder. */
  taken: number; stuck: number; name: string; tried: number | null;
}
export interface Rf123Done {
  submitted: number; taken: number; submits: number; tried: number | null; unsure: number;
  /** `away`: the file is not in Draft: FTP did not give it, or it has not come yet. */
  stuck: Array<{ id: string; name: string; reason: string; away?: true }>;
  trial: boolean; steps: string[]; inNew: number | null; asked: AskedDialog[];
}
export type Rf123Result = ({ ok: true } & Rf123Done) | ({ ok: false; code: string; reason: string } & Rf123Done);
export interface Rf123Options { signal?: AbortSignal; onProgress?: (p: Rf123Progress) => void; [timing: string]: unknown }
export function runRf123Submit(page: Rf123Page, want: Rf123Want, options?: Rf123Options): Promise<Rf123Result>;
