import type { CdpConnection } from "../webdriver/cdp.mjs";
type Press<A extends unknown[] = []> = (...args: A) => Promise<boolean | null>;
export interface CreativeZone { mark: string; /** How many can be seen; an empty box is none. */ pictures: number; /** How many the site counts ("2 of 2"), finished or not; 0 = it does not say. */ listed: number; busy: boolean; wrong: string }
export interface CreativeReading {
  origin: string; path: string; signIn: boolean; signedIn: boolean; editor: boolean; home: boolean; onSite: boolean; locked: boolean;
  form: {
    category: string; subcategory: string; options: [string[], string[]]; title: string | null; /** What the page has against it. */ titleNote: string; words: number; ai: boolean | null; prices: Record<string, string>; properties: string[];
  } | null;
  sale: CreativeZone | null; gallery: CreativeZone | null; can: { save: boolean; publish: boolean };
  dialog: { text: string; buttons: Array<{ text: string; handle: string }> } | null; problems: string; notice: string;
}
export interface TagsWant { tags: string[]; ms: number; slowest?: number | null; open?: boolean | null }
export interface TagsDone { added: string[]; unknown: string[]; left: string[]; slowest: number | null; open: boolean | null; field: boolean }
export interface CreativePage {
  /** After Cancel: what was not begun is not begun any more. Only a page that may be slow has it (pluginpage.mjs). */
  stop?(): void;
  open(): Promise<void>; read(): Promise<CreativeReading | null>;
  pick: Press<[number, string]>; title: Press<[string]>; openSeo: Press; seo: Press<[{ title: string; description: string }]>; describe: Press<[string[]]>; typeDescription(paragraphs: string[]): Promise<boolean>;
  ai: Press<[boolean]>; prices(wanted: Record<string, number>): Promise<string[] | null>; properties(names: string[]): Promise<string[] | null>; values(values: Record<string, string>): Promise<string[] | null>;
  occasions(tags: string[]): Promise<string[] | null>; tags(want: TagsWant): Promise<TagsDone | null>; attach(field: "gallery" | "sale", paths: string[]): Promise<boolean>; show: Press<["gallery" | "sale"]>; outline(): Promise<string | null>; save: Press; publish: Press;
}
export type StepRunner = (step: (kit: any, arg?: any) => unknown, arg?: unknown) => Promise<any>;
export interface PageIo { open(): Promise<void>; attach(selector: string, paths: string[]): Promise<boolean>; write(text: string): Promise<void> }
export const CREATIVE_ORIGIN: string;
export const NEW_PATH: string;
export const NEW_PAGE: string;
export function pageOf(run: StepRunner, io: PageIo, origin: string): CreativePage;
export function stepSource(fn: (...args: any[]) => unknown, arg?: unknown): string;
export function cdpCreativePage(connection: CdpConnection, sessionId: string, origin?: string): CreativePage;
