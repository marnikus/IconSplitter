// creativemarket.ts — the shop Creative Market (2026-12-26, docs/current/sor/stock-upload-creative-market.md): one
// product per icon or artboard, made on its website by the robot of the local helper. What a product says is built
// here from the accepted metadata and the files; what is the same for all products is the user's own answer. Pure.

import { isRecord } from "../isrecord";
import { CREATIVE_MOST_DOLLARS, priceRowsOf, type PriceList } from "./creativeprices";
import { DEFAULT_TIMEOUT } from "./presetnorm";
import type { StockFtpPreset, StockTargetOptions, UploadFormatKey } from "./types";

export const CREATIVE_ID = "creative-market";
export const CREATIVE_PRODUCTS_URL = "https://creativemarket.com/account/dashboard/products";

/** Not a file server: no address, port or password of it is ever used. */
export const CREATIVE_PRESET: StockFtpPreset = {
  id: CREATIVE_ID, name: "Creative Market", template: "creative-market", protocol: "creative-web", host: "creativemarket.com", port: 443, remoteDir: "/account/products/new",
  passive: true, tlsPolicy: "strict", pinnedCertSha256: "", timeoutMs: DEFAULT_TIMEOUT,
};
/** What a buyer gets, packed into one ZIP. */
export const CREATIVE_OPTIONS: Readonly<Record<string, StockTargetOptions>> = {
  [CREATIVE_ID]: { formats: { raster: true, svg: true, eps: true, zip: false }, combineTitleDescription: false },
};
export const isCreative = (stock: Pick<StockFtpPreset, "protocol">): boolean => stock.protocol === "creative-web";

/** The preview its page asks for. */
export const CREATIVE_PREVIEW = { width: 1820, height: 1214 } as const;
/** Each product takes the robot a minute or more: more than this at once is a mistake, or a job for tomorrow. */
export const CREATIVE_MOST = 100;
const CATEGORY = "Icons";
export const CREATIVE_SUBCATEGORIES = ["Duotone", "Emojis", "Outline", "Solid"] as const;
/** As the user filled the page (2026-12-26). */
const PROPERTIES = ["Layered", "Dimensions", "DPI", "Vector"];
/** What the page takes of the texts for search engines. */
const SEO = { title: 55, description: 155 };
const MAX_TAGS = 60;

export type CreativeWay = "window" | "plugin";
/** `ai`: the site asks whether generative AI was used; null = the user has not said it, and nobody says it for them. */
export interface CreativeSettings extends PriceList {
  subcategory: string; dpi: number; ai: "yes" | "no" | null; finish: "draft" | "publish";
  /** Where products are made: in the app's own Chrome window, or through the plugin in the user's Chrome; null = not chosen (creativeway.ts). */
  by: CreativeWay | null;
}
export const CREATIVE_DEFAULTS: CreativeSettings = { subcategory: "Outline", personal: 14, commercial: 17, extended: 56, priceRows: [], dpi: 72, ai: null, finish: "publish", by: null };

export const CREATIVE_MOST_DPI = 2400;
const whole = (raw: unknown, fallback: number, most: number): number => (typeof raw === "number" && Number.isInteger(raw) && raw >= 1 && raw <= most ? raw : fallback);

/**
 * Saved answers, checked; what is damaged is the default, and an unknown AI answer is no answer. "Draft" counts since
 * version 2 only: before, it stood there without being chosen (user, 2026-12-27: "publish, not save as draft").
 */
export function creativeSettingsOf(raw: unknown): CreativeSettings {
  const saved = isRecord(raw) ? raw : {}, d = CREATIVE_DEFAULTS;
  return {
    subcategory: CREATIVE_SUBCATEGORIES.find((name) => name === saved.subcategory) ?? d.subcategory,
    personal: whole(saved.personal, d.personal, CREATIVE_MOST_DOLLARS), commercial: whole(saved.commercial, d.commercial, CREATIVE_MOST_DOLLARS), extended: whole(saved.extended, d.extended, CREATIVE_MOST_DOLLARS), priceRows: priceRowsOf(saved.priceRows),
    dpi: whole(saved.dpi, d.dpi, CREATIVE_MOST_DPI), ai: saved.ai === "yes" || saved.ai === "no" ? saved.ai : null, finish: saved.finish === "draft" && saved.v === 2 ? "draft" : "publish",
    by: saved.by === "plugin" || saved.by === "window" ? saved.by : null,
  };
}

export interface CreativeProduct {
  id: string; title: string; paragraphs: string[]; tags: string[]; seo: { title: string; description: string }; size: string;
  /** By the names of the page's fields (creativeprices.ts). */ prices: Record<string, number>;
  /** The words the helper named the files by; the first preview is the one buyers see first. */
  files: { sale: string; previews: string[] };
}
export interface CreativeForm { category: string; subcategory: string; dpi: number; properties: string[]; ai: boolean }
export interface CreativeWant { products: CreativeProduct[]; form: CreativeForm; publish: boolean; by: CreativeWay }

/** The answers for all products of a run; null while the AI question has none. */
export function creativeFormOf(s: CreativeSettings): CreativeForm | null {
  if (s.ai === null) return null;
  return { category: CATEGORY, subcategory: s.subcategory, dpi: s.dpi, properties: PROPERTIES, ai: s.ai === "yes" };
}

/** Cut at a word, never inside one. */
export function cutAtWord(text: string, most: number): string {
  if (text.length <= most) return text;
  const head = text.slice(0, most + 1), space = head.lastIndexOf(" ");
  return (space > 0 ? head.slice(0, space) : text.slice(0, most)).replace(/[\s,;:–-]+$/, "");
}

/** "JPG, SVG and EPS". */
export const listed = (names: readonly string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
const kindOf = (fileName: string): string => (fileName.split(".").pop() ?? "").toUpperCase().replace("JPEG", "JPG");

/** The most its field "Dimensions" takes (user, 2026-12-27: "dimensions has max allowed size - 3,640 × 10,920 px"). */
export const CREATIVE_SIZE_MOST = { width: 3640, height: 10920 } as const;
interface Size { width: number; height: number }

/** The same proportions, no side over the most. */
export function fittedSize({ width, height }: Size): Size {
  const k = Math.min(1, CREATIVE_SIZE_MOST.width / width, CREATIVE_SIZE_MOST.height / height);
  return { width: Math.round(width * k), height: Math.round(height * k) };
}

export interface ProductSource {
  id: string; /** Short enough for the site (shorttitle.ts). */ title: string; metadata: { title: string; description: string; tags: readonly string[] };
  /** Names of the files in the ZIP; none = the ZIP is a ready one. */
  packed: readonly string[];
  size: Size; prices: CreativeProduct["prices"]; files: CreativeProduct["files"];
  /** Line icons alone (`isLineStroke`): every line is a live stroke. The other styles have filled shapes. */
  strokes: boolean;
}

/** For line icons (user, 2026-12-30: "add … that all strokes are editable and with a changeable width"); a JPG alone has none. */
function strokeWords({ strokes, packed }: ProductSource): string {
  const vector = packed.map(kindOf).filter((kind) => kind === "SVG" || kind === "EPS");
  if (!strokes || (packed.length > 0 && vector.length === 0)) return "";
  const where = vector.length === 0 ? "" : ` (${listed(vector)} ${vector.length === 1 ? "file" : "files"})`;
  return `All strokes are editable, and their width can be changed${where}.`;
}

export function creativeProductOf(source: ProductSource): CreativeProduct {
  const { id, title, metadata, packed, size, prices, files } = source;
  const full = metadata.title.trim(), shown = fittedSize(size), description = metadata.description.trim();
  const inside = packed.length === 0 ? "One ZIP file" : `Included files: ${listed(packed.map(kindOf))} in one ZIP file`;
  return {
    id, title, paragraphs: [description, strokeWords(source), `${inside}. Size of the artwork: ${size.width} × ${size.height} px.`].filter((p) => p !== ""),
    tags: [...new Set(metadata.tags.map((t) => t.trim()).filter((t) => t !== ""))].slice(0, MAX_TAGS),
    seo: { title: cutAtWord(full, SEO.title), description: cutAtWord(description === "" ? full : description, SEO.description) },
    size: `${shown.width}x${shown.height}`, prices, files,
  };
}

/** What became of one product; `unknown` = nobody can tell whether the site kept it. */
export interface CreativeMade { id: string; title: string; state: "draft" | "published" | "failed" | "unknown"; path: string; note: string; unknownTags: string[]; leftTags: string[] }
const STATES: readonly CreativeMade["state"][] = ["draft", "published", "failed", "unknown"];
const words = (raw: unknown): string[] => (Array.isArray(raw) ? raw.filter((t): t is string => typeof t === "string") : []);
const text = (raw: unknown): string => (typeof raw === "string" ? raw.slice(0, 300) : "");

function madeOf(raw: unknown): CreativeMade[] {
  const state = isRecord(raw) ? STATES.find((s) => s === raw.state) : undefined;
  if (!isRecord(raw) || state === undefined || typeof raw.id !== "string") return [];
  return [{ id: raw.id, title: text(raw.title), state, path: /^\/[\w/-]*$/.test(text(raw.path)) ? text(raw.path) : "", note: text(raw.note), unknownTags: words(raw.unknownTags), leftTags: words(raw.leftTags) }];
}
export const creativeMadeOf = (raw: unknown): CreativeMade[] => (Array.isArray(raw) ? raw.flatMap(madeOf) : []);
/** What became of an upload: products asked for, and those the robot began. `broken` = its run ended before its time: the next one would too. */
export interface CreativeOutcome { publish: boolean; asked: number; products: CreativeMade[]; broken?: boolean }
export const isMade = ({ state }: CreativeMade): boolean => state === "draft" || state === "published";

interface SentFile { targetId: string; itemId: string; format: UploadFormatKey }

/** Said before anything is sent. */
export function collectCreativeWarnings(targets: readonly StockFtpPreset[], tasks: readonly SentFile[]): string[] {
  const mine = tasks.filter((t) => targets.some((stock) => isCreative(stock) && stock.id === t.targetId));
  const products = new Set(mine.map((t) => t.itemId)).size;
  return products > CREATIVE_MOST ? [`Creative Market gets at most ${CREATIVE_MOST} products in one upload: ${products - CREATIVE_MOST} stay for the next one.`] : [];
}
