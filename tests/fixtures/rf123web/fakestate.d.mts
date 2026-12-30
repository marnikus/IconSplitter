import type { Rf123Sent } from "../../../tools/bridge/rf123web/flow.mjs";
export interface FakeFile { id: string; name: string; complete: boolean }
export interface Rf123Flags {
  pageSize?: number; pending?: number;
  /** So many loads show the home page with nobody signed in, or (after it) with somebody. */
  signedOutLoads?: number; homeLoads?: number;
  /** The licence pop-up opens with Editorial chosen. */
  editorial?: boolean;
  /** The first click on these ids does nothing. */
  deadOnce?: string[];
  /** So many files are taken out of the FTP folder at each look; the queue keeps this status for ever; these names go to its list of refused files. */
  takeAtOnce?: number; queueStatus?: string; refusedOnFtp?: string[];
  /**
   * Vectors 123RF works on for long (user, 2026-12-30): taken in like the others (`before`: by an earlier run), they stand in the list of
   * unsuccessful files, with `words`, for so many `looks`. `then` they come to Draft, stand in the list of files to take in, or are refused.
   */
  inWork?: { names: string[]; looks: number; then: "draft" | "list" | "refuse"; before?: boolean; words?: string };
  /** Files that reach the FTP folder only when it is looked at again. */
  afterRefresh?: FakeFile[];
  /** What the site does with an empty FTP folder: an empty queue (default), one that says "Completed", or the page before it stays. */
  nothing?: "completed" | "stays";
  /** The page in another language: `#` stands for the number. */
  words?: { completed?: string; total?: string; submit?: string };
  /** After Proceed so many loads of Draft do not get ready: they show no number, or only that. */
  slowLoads?: number; slowShows?: "number";
  /** 123RF took these out of the FTP folder by itself and still works on them. */
  underway?: FakeFile[];
  /** Taken in, but not in Draft before so many loads, so many with each; so many never come. */
  arriveLoads?: number; arrivePerLoad?: number; lost?: number;
  /** These stay in Draft although they are complete. */
  refuse?: string[]; deadSubmit?: boolean;
  /** A message that always stands on Manage Content; 123RF needs so long to answer Submit, or Proceed. A load before that cuts it off. */
  banner?: string; submitMs?: number; proceedMs?: number;
  /** 123RF's tutorial lies over Manage Content at every load, until it is skipped. */
  tour?: boolean;
  /** A pop-up after Submit, with its words; it sends on "Yes". */
  ask?: string; /** How fast the "person" of the browser test answers it. */ personMs?: number;
}
export interface Rf123State {
  ftp: FakeFile[]; draft: FakeFile[]; listed: FakeFile[]; refused: FakeFile[]; working: FakeFile[]; pending: number; flags: Rf123Flags; loads: number; submits: string[][]; notes: string[];
  /** How often 123RF's agreement was accepted. */
  terms: number; slowed: number; words: { completed: string; total: string; submit: string };
  load(n: number): any; take(): any; refresh(): void; proceed(): void; submit(ids: string[]): any;
}
export function fakeFile(n: number, patch?: Partial<FakeFile>): FakeFile;
export function fakeFiles(count: number, from?: number, patchOf?: (n: number) => Partial<FakeFile>): FakeFile[];
export function sentFor(files: FakeFile[], at?: number): Rf123Sent[];
export function createRf123State(files?: { ftp?: FakeFile[]; draft?: FakeFile[] }, flags?: Rf123Flags): Rf123State;
