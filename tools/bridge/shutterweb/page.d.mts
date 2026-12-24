import type { CdpConnection } from "../webdriver/cdp.mjs";
import type { AskedDialog } from "./flow.mjs";
/** `unsure`: the card shows only a part of the name; the title over its form has all of it. */
export interface ShutterCard { id: string; name: string; picked: boolean; attention: boolean; unsure?: boolean }
export interface ShutterForm {
  title: string; description: string; category: string; imageType: string; commercial: boolean; keywords: string[]; typed: string;
  canSubmit: boolean; count: number | null; errors: string;
}
export interface ShutterReading {
  origin: string; path: string; onSite: boolean; signedIn: boolean; home: boolean; signIn: false; onTab: boolean; lang: string | null; images: number | null; /** Files in review: the number of tab Pending. */ pending: number | null;
  page: { n: number; of: number }; cards: ShutterCard[]; /** The page offers its button "Select page". */ selectPage: boolean; form: ShutterForm | null; dialog: AskedDialog | null; notice: string;
}
type Press<A extends unknown[] = []> = (...args: A) => Promise<unknown>;
export interface ShutterPage {
  open(): Promise<void>; read(): Promise<ShutterReading | null>; choices(): Promise<string[] | null>;
  nextPage: Press; selectPage: Press; toggle: Press<[string]>; setDescription: Press<[string, string]>; typeKeywords: Press<[string, string]>; enterKeywords: Press;
  openChoices: Press<["category1" | "imageType"]>; pick: Press<[string]>; closeChoices: Press; commercial: Press; save: Press; submit: Press<[string[]]>;
  /** Only a page that is looked at: one click for "this file alone", its ways to tick, why files are missing. */
  only?: Press<[string]>; all?: Press; tries?: number; why?(): string | null; /** Reads the next picture in another size. */ again?(): void; rest?(): Promise<void>;
  bySight?(names: string[]): ShutterPage;
}
export type StepRunner = (step: (kit: any, arg?: any) => unknown, arg?: unknown) => Promise<any>;
export const SHUTTER_ORIGIN: string;
export const TAB_PATH: string;
export function pageOf(run: StepRunner, open: () => Promise<void>, origin: string): ShutterPage;
export function stepSource(fn: (...args: any[]) => unknown, arg?: unknown): string;
export function cdpShutterPage(connection: CdpConnection, sessionId: string, origin?: string): ShutterPage;
