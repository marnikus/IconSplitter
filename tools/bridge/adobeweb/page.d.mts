import type { CdpConnection } from "../webdriver/cdp.mjs";
export interface AdobeTile { id: string | null; selected: boolean; state: "red" | "ready" | "broken" | "busy"; saveFailed: boolean }
export interface AdobePanel {
  ids: string[]; name: string; category: string | null; noPeople: boolean; answered: boolean; ai: "yes" | "no" | "mixed" | null;
  title: string | null; keywords: number | null; leftOut: boolean;
}
export interface AdobeReading {
  origin: string; path: string; onAdobe: boolean; signedIn: boolean; signIn: boolean; loading: boolean; total: number | null;
  /** Adobe's own reason why this account may not submit now. */
  blocked: "limit" | "payout" | null; tiles: AdobeTile[];
  submit: { can: boolean; count: number }; saving: boolean; canSave: boolean; sent: boolean; panel: AdobePanel | null;
}
export interface AdobeDialog {
  step: "none" | "loading" | "terms" | "human" | "review"; open?: number; boxes?: number; can?: boolean; total?: number; on?: number;
  aiWarning?: boolean; faceWarning?: boolean; faceIds?: string[]; faces?: number; busy?: boolean;
  /** The last Submit can be pressed. */
  canSend?: boolean;
}
type Press<A extends unknown[] = []> = (...args: A) => Promise<unknown>;
export type AdobeTab = "uploads" | "uploads/rejected" | "uploads/review";
export interface AdobeDeclinedReading {
  origin: string; path: string; onAdobe: boolean; signedIn: boolean; signIn: boolean; loading: boolean; onTab: boolean; total: number | null; ids: Array<string | null>;
}
export interface AdobeDeclinedPage {
  open(n: number): Promise<void>; read(): Promise<AdobeDeclinedReading | null>; pressSignIn: Press; pick: Press<[number]>;
  reason(): Promise<{ id: string; name: string; date: unknown; cause: number | null; label: string } | null>;
}
export interface AdobePage {
  declined: AdobeDeclinedPage; review: Pick<AdobeDeclinedPage, "open" | "read" | "pressSignIn">;
  open(n: number): Promise<void>; read(): Promise<AdobeReading | null>; dialog(): Promise<AdobeDialog | null>;
  pressSignIn: Press; selectAll: Press; selectOne: Press<[number]>; setCategory: Press<[string]>; setNoPeople: Press; toggleAi: Press;
  setTitle: Press<[string, string]>; save: Press; submit: Press; tickTerm: Press; continueTerms: Press; tickAllFinal: Press; dropFaces: Press;
  sendFinal: Press<[number]>; closeDialog: Press;
}
export type StepRunner = (step: (kit: any, arg?: any) => unknown, arg?: unknown) => Promise<any>;
export const ADOBE_ORIGIN: string;
export const PAGE_SIZE: number;
export function tabUrl(origin: string, path: string, tab: AdobeTab, n: number): string;
export function pageOf(run: StepRunner, open: (n: number, tab: AdobeTab) => Promise<void>, origin: string): AdobePage;
export function stepSource(fn: (...args: any[]) => unknown, arg?: unknown): string;
export function cdpAdobePage(connection: CdpConnection, sessionId: string, origin?: string): AdobePage;
