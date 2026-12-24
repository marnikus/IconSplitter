import type { ShutterFile } from "../../../tools/bridge/shutterweb/flow.mjs";
export interface FakeUpload { id: string; name: string; description: string; keywords: string[]; category: string; imageType: string; commercial: boolean }
export interface ShutterFlags {
  pageSize?: number; lang?: string; formMs?: number;
  /** So many loads show the sign-in, or (after it) the home page, first. */
  signedOutLoads?: number; homeLoads?: number;
  /** How the keyword field splits a list: while typing, on Enter (seen by its number, too), one word at a time, or not at all. */
  keywords?: "change" | "enter" | "keypress" | "single" | "never";
  /** Only a card's own tick box chooses it. */
  noCtrl?: boolean;
  /** Shift and a click choose one file only. */
  noShift?: boolean;
  /** The bar with "Select page" shows from so many ticked files on (1, as on the user's screenshot of 2026-12-24), or never. */
  barFrom?: number;
  /** The page that only looks like it: so long after a load the pictures are still empty. */
  pictureMs?: number;
  /** New files have no picture, and so no number, until a second one is ticked. */
  latePictures?: boolean;
  /** Saving several files takes so long for each, and the cards say so one after another; so many files leave the tab with each load. */
  slowSave?: number; leaving?: number;
  /** Of one Save for several files only so many are saved. */
  savesAtOnce?: number;
  /** Words the site does not take. */
  badWords?: string[];
  /** A card says that it is ready only after the page was loaded again. */
  lazyCards?: boolean;
  /** Saved, but these keep "Needs attention". */
  neverReady?: string[]; deadSave?: boolean; deadSubmit?: boolean; deadList?: boolean;
  /** A pop-up after Submit, with its words; it sends on "Yes", not on "No". */
  ask?: string;
  /** How fast the "person" of the browser test answers it. */
  personMs?: number;
  refuse?: string[]; notice?: string;
  /** Files in review before the test sends any. */
  pending?: number;
}
export interface ShutterState {
  files: FakeUpload[]; flags: ShutterFlags; submits: FakeUpload[][]; saves: number; loads: number; /** What was pressed that sends nothing: "Select page", "Delete". */ notes: string[];
  load(n: number): any; save(draft: FakeUpload): any; submit(ids: string[]): any;
}
export const CATEGORIES: string[];
export function fakeUpload(n: number, patch?: Partial<FakeUpload>): FakeUpload;
export function fakeUploads(count: number, patchOf?: (n: number) => Partial<FakeUpload>): FakeUpload[];
export function textsFor(files: FakeUpload[], patchOf?: (f: FakeUpload) => Partial<ShutterFile>): ShutterFile[];
export function createShutterState(files: FakeUpload[], flags?: ShutterFlags): ShutterState;
