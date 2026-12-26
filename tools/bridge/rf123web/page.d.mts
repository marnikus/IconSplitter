import type { CdpConnection } from "../webdriver/cdp.mjs";
type Press<A extends unknown[] = []> = (...args: A) => Promise<boolean | null>;
export interface Rf123Queue { status: string; done: boolean; working: boolean; names: string[]; total: number; refused: string[] }
export interface Rf123Reading {
  origin: string; path: string; signIn: boolean; signedIn: boolean; home: boolean; onSite: boolean;
  screen: "" | "manage" | "choose" | "license" | "upload" | "queue"; onTab: boolean; commercial: boolean;
  counts: { draft: number | null; pending: number | null }; page: { n: number; of: number };
  cards: Array<{ id: string; picked: boolean; complete: boolean }>; submit: { count: number | null; can: boolean } | null;
  queue: Rf123Queue | null; dialog: { text: string; buttons: Array<{ text: string; handle: string }> } | null; /** 123RF's tutorial lies over the page. */ tour: boolean; notice: string;
}
export interface Rf123Page {
  open(): Promise<void>; read(): Promise<Rf123Reading | null>;
  uploadContent: Press; vectors: Press; commercial: Press; license: Press; viaFtp: Press; refresh: Press; proceed: Press;
  selectAll: Press; toggle: Press<[string]>; goTo: Press<[number]>; submit: Press<[string[]]>;
}
export type StepRunner = (step: (kit: any, arg?: any) => unknown, arg?: unknown) => Promise<any>;
export const RF123_ORIGIN: string;
export const DRAFT_PATH: string;
export function pageOf(run: StepRunner, open: () => Promise<void>, origin: string): Rf123Page;
export function stepSource(fn: (...args: any[]) => unknown, arg?: unknown): string;
export function cdpRf123Page(connection: CdpConnection, sessionId: string, origin?: string): Rf123Page;
