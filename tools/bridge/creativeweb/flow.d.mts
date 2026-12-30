import type { AskedDialog } from "../shutterweb/flow.mjs";
import type { CreativePage } from "./page.mjs";
export interface CreativeProduct {
  id: string; title: string; paragraphs: string[]; tags: string[]; seo: { title: string; description: string };
  /** "5500x3000", in pixels. */ size: string;
  /** In dollars, by the names of the page's fields. */ prices: Record<string, number>;
  /** Paths on this computer. */ files: { sale: string; previews: string[] };
}
export interface CreativeForm { category: string; subcategory: string; dpi: number; properties: string[]; ai: boolean }
export interface CreativeWant { products: CreativeProduct[]; form: CreativeForm; publish: boolean; /** Through the plugin in the user's Chrome, or in the robot's window (also when it is not said). */ by?: "window" | "plugin" }
/** `unknown` = nobody knows whether the site kept it. */
export interface CreativeMade { id: string; title: string; state: "draft" | "published" | "failed" | "unknown"; path: string; note: string; unknownTags: string[]; leftTags: string[] }
export interface CreativeProgress { phase: string; /** The how manieth product. */ round: number; total: number | null; submitted: number; stuck: number; name: string }
export interface CreativeDone {
  submitted: number; submits: number; tried: null; unsure: number; stuck: Array<{ id: string; name: string; reason: string }>; steps: string[]; inNew: null;
  asked: AskedDialog[]; products: CreativeMade[]; publish: boolean;
  /** How the place for pictures was built (no words, no addresses), when the last picture was waited for. */ outline: string;
}
export type CreativeResult = ({ ok: true } & CreativeDone) | ({ ok: false; code: string; reason: string } & CreativeDone);
export interface CreativeOptions { signal?: AbortSignal; onProgress?: (p: CreativeProgress) => void; [timing: string]: unknown }
export const DEFAULTS: Readonly<Record<string, number>>;
export function runCreative(page: CreativePage, want: CreativeWant, options?: CreativeOptions): Promise<CreativeResult>;
