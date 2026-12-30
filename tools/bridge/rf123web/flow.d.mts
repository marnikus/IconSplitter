import type { AskedDialog } from "../shutterweb/flow.mjs";
import type { Rf123Page } from "./page.mjs";
/** One file the app sent to 123RF, and when. */
export interface Rf123Sent { name: string; at: number }
export interface Rf123Want {
  sent: Rf123Sent[]; stopBeforeSubmit?: boolean;
  /** Icons uploaded and not submitted yet; null = not known. `maybe`: so many more may turn up in Draft from before. */
  due?: number | null; maybe?: number;
  /** The newest upload the submit before this one knew; null = none. What was sent before it holds this run no more. */
  since?: number | null;
}
/** For the next run: the newest upload this one knew, the files left of all up to it, and those that were nowhere. */
export interface Rf123Settled { at: number; left: number; maybe: number }
export interface Rf123Progress {
  phase: string; round: number; page: number; total: number | null; onPage: number; submitted: number; ready: number;
  /** Files 123RF took out of its FTP folder. */
  taken: number; stuck: number; name: string; tried: number | null;
}
export interface Rf123Done {
  submitted: number; taken: number; submits: number; tried: number | null; unsure: number;
  /** `away`: the file is not in Draft: FTP did not give it, or it has not come yet. `unsuccessful`: 123RF lists it so at the end. */
  stuck: Array<{ id: string; name: string; reason: string; away?: true; unsuccessful?: "queue" | "refused" }>;
  trial: boolean; steps: string[]; inNew: number | null; asked: AskedDialog[];
  due: number | null; settled: Rf123Settled | null;
  /** Files of earlier uploads that 123RF still lists as unsuccessful, with its words. */
  leftover: Array<{ name: string; why: string; unsuccessful: "queue" | "refused" }>;
}
export type Rf123Result = ({ ok: true } & Rf123Done) | ({ ok: false; code: string; reason: string } & Rf123Done);
export interface Rf123Options { signal?: AbortSignal; onProgress?: (p: Rf123Progress) => void; [timing: string]: unknown }
export function runRf123Submit(page: Rf123Page, want: Rf123Want, options?: Rf123Options): Promise<Rf123Result>;
