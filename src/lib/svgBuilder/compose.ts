// compose.ts — pure composition of the standalone, editable sheet SVG. The same
// approved asset ids and layout that paint the preview are the ones the export
// names (RULE 15/22). Empty-cell placeholders and lock buttons are preview-only
// overlays and are never part of this document.
import { configFingerprint } from "./config";
import { bannerMarkup, type HeroPainter } from "./banner";
import { attr, escapeText, round, textEl } from "./markup";
import { cellGroupOf } from "./svgAsset";
import { styleOfId } from "./iconstyles";
import { iconsForStyle } from "./stylepaints";
import { isEmptySlot } from "./slots";
import { captionOf } from "./assets";
import type { BuilderIconAsset, CellFrame, SheetConfig, SheetDocument, SheetLayout, SheetMetadata } from "./types";

export interface ComposeSheetArgs {
  config: SheetConfig;
  layout: SheetLayout;
  assets: readonly BuilderIconAsset[];
  placedIds: readonly string[];
  svgTexts: Readonly<Record<string, string>>;
  metadata?: SheetMetadata | null;
}

interface Placed { id: string; asset: BuilderIconAsset | undefined; frame: CellFrame }

const ASSET_INDEX = new WeakMap<readonly BuilderIconAsset[], Map<string, BuilderIconAsset>>();

export function assetIndexOf(assets: readonly BuilderIconAsset[]): Map<string, BuilderIconAsset> {
  const cached = ASSET_INDEX.get(assets);
  if (cached !== undefined) return cached;
  const built = new Map(assets.map((asset) => [asset.id, asset]));
  ASSET_INDEX.set(assets, built);
  return built;
}

export function composeSheet(args: ComposeSheetArgs): SheetDocument {
  const byId = assetIndexOf(args.assets);
  const placed: Placed[] = [...new Set(args.placedIds)].slice(0, args.layout.cells.length)
    .map((id, index) => ({ id, asset: byId.get(id), frame: args.layout.cells[index] }))
    .filter((p) => !isEmptySlot(p.id));
  const brokenIds: string[] = [];
  const cells = placed.map((p) => cellMarkup(args, p, brokenIds));
  const fingerprint = configFingerprint(args.config);
  const metadata = args.metadata ?? null;
  const ids = placed.map((p) => p.id);
  const sources = placed.flatMap((p) => (p.asset === undefined ? [] : [{ id: p.id, fingerprint: p.asset.fingerprint }]));
  const copy = sheetCopy(metadata, args.config.banner);
  const svg = [
    rootOpen(args.config, fingerprint),
    headOf(metadata?.state === "accepted" && metadata.title !== "" ? metadata.title : copy.title, metadata),
    backgroundOf(args.config), bannerOf(args, copy, ids), `<g data-export="icons">${cells.join("")}</g>`,
    captionsOf(args, placed), "</svg>",
  ].join("");
  return { svg, placedIds: ids, brokenIds: [...new Set(brokenIds)], sourceFingerprints: sources, configFingerprint: fingerprint, metadata };
}

/**
 * The banner words. Since 2026-11-14 metadata never replaces them: a generated
 * answer writes its Title-Artboard into the banner title instead (the metadata
 * title stays search metadata). `metadata` is kept for the callers' shape.
 */
export function sheetCopy(_metadata: SheetMetadata | null, banner: SheetConfig["banner"]): { title: string; subtitle: string } {
  return { title: banner.title, subtitle: banner.subtitle };
}

function cellMarkup(args: ComposeSheetArgs, p: Placed, brokenIds: string[]): string {
  if (p.asset === undefined) return ""; // not in the library (declined / removed): never drawn, never "Unavailable" (2026-11-14)
  const code = args.svgTexts[p.id];
  const cell = p.asset !== undefined && typeof code === "string" && code !== ""
    ? cellGroupOf({ code, asset: p.asset, frame: p.frame, style: penOf(args.config.icons, p.frame) }) : null;
  if (cell !== null && cell.ok) return cell.html;
  brokenIds.push(p.id);
  return brokenMarkup(p.frame, p.id, cell?.ok === false ? cell.error : "approved SVG is still loading or unreadable");
}

/** A big icon's own stroke (2026-11-23): outlined and colored icons alike. */
function penOf(icons: SheetConfig["icons"], frame: CellFrame): SheetConfig["icons"] {
  return frame.stroke === undefined ? icons : { ...icons, strokeWidth: frame.stroke, coloredStrokeWidth: icons.coloredStrokeWidth > 0 ? frame.stroke : 0 };
}

function rootOpen(config: SheetConfig, fingerprint: string): string {
  const { width, height } = config.artboard;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" `
    + `data-config-fingerprint="${attr(fingerprint)}" data-approved-only="true" role="img">`;
}

function headOf(title: string, metadata: SheetMetadata | null): string {
  const accepted = metadata?.state === "accepted" ? metadata : null;
  const cleanTitle = title.trim();
  const titleTag = cleanTitle !== "" ? `<title>${escapeText(cleanTitle)}</title>` : "";
  const desc = accepted !== null && accepted.description.trim() !== ""
    ? (accepted.tags.length > 0 ? `${accepted.description}. Tags: ${accepted.tags.join(", ")}` : accepted.description)
    : "";
  const descTag = desc !== "" ? `<desc>${escapeText(desc)}</desc>` : "";
  return `${titleTag}${descTag}`;
}

function backgroundOf(config: SheetConfig): string {
  const { width, height, background, radius } = config.artboard;
  return `<rect x="0" y="0" width="${width}" height="${height}" rx="${radius}" fill="${attr(background)}" data-artboard="true"/>`;
}

function bannerOf(args: ComposeSheetArgs, copy: { title: string; subtitle: string }, ids: readonly string[]): string {
  const box = args.layout.banner;
  if (box === null) return "";
  return bannerMarkup({ banner: args.config.banner, box, artboardWidth: args.config.artboard.width,
    title: copy.title, subtitle: copy.subtitle, hero: heroPainter(args, ids), canvas: args.config.artboard.background });
}

/** The hero glyph: the chosen library icon, else the first placed icon; the banner's Icon stroke in the given ink. */
function heroPainter(args: ComposeSheetArgs, ids: readonly string[]): HeroPainter {
  const id = args.config.banner.heroIconId ?? ids[0];
  const asset = args.assets.find((a) => a.id === id);
  const code = id === undefined ? undefined : args.svgTexts[id];
  return (x, y, size, ink) => {
    if (asset === undefined || typeof code !== "string" || code === "") return "";
    const frame: CellFrame = { index: -1, x, y, size, glyph: size, captionY: 0, captionSize: 0 };
    const pen = args.config.banner.heroStroke; // a colored hero (2026-11-23): its strokes take the ink and pen too; its fills stay its own
    // its style's own fill (2026-11-30); the ink and pen go on every style's strokes, so no per-style entry may override them
    const icons = iconsForStyle(args.config.icons, styleOfId(asset.id));
    const cell = cellGroupOf({ code, asset, frame, style: { ...icons, styles: undefined, color: ink, strokeWidth: pen, coloredStroke: ink, coloredStrokeWidth: pen } });
    return cell.ok ? cell.html : "";
  };
}

/** Captions: centred, letter-spaced .075em, ALL one size (2026-11-16): the caption size, shrunk only as far as the longest needs to fit its box. */
function captionsOf(args: ComposeSheetArgs, placed: readonly Placed[]): string {
  const grid = args.config.grid;
  if (!grid.captions) return "";
  const rows = placed.flatMap(({ asset, frame }) => {
    if (asset === undefined) return [];
    const typed = args.config.banner.captionTexts[asset.id]; // typed by hand: shown exactly as typed (2026-11-14)
    const caption = captionOf(asset);
    return [{ asset, frame, label: typed ?? (grid.captionCase === "upper" ? caption.toUpperCase() : caption) }];
  });
  const fit = (r: (typeof rows)[number]) => Math.min(1, (r.frame.size * 0.96) / Math.max(1, r.label.length * r.frame.captionSize * 0.67));
  const shrink = Math.min(1, ...rows.map(fit));
  const texts = rows.map(({ asset, frame, label }) =>
    // Each caption is marked (2026-11-14) so the quick editor can target it.
    `<g data-caption="${frame.index}" data-caption-id="${attr(asset.id)}">${textEl({ x: frame.x + frame.size / 2, y: frame.captionY, value: label, size: Math.max(3.2, frame.captionSize * shrink), colour: grid.captionColor,
      face: "sans", weight: 500, anchor: "middle", spacing: "0.075em" })}</g>`);
  return `<g data-export="captions">${texts.join("")}</g>`;
}

function brokenMarkup(frame: CellFrame, id: string, reason: string): string {
  return `<g data-broken-asset="${attr(id)}" data-reason="${attr(reason)}">`
    + `<rect x="${round(frame.x)}" y="${round(frame.y)}" width="${round(frame.size)}" height="${round(frame.size)}" rx="6" fill="none" stroke="#C85A5A" stroke-dasharray="4 4"/>`
    + `${textEl({ x: frame.x + frame.size / 2, y: frame.y + frame.size / 2, value: "Unavailable", size: 10,
      colour: "#C85A5A", face: "sans", weight: 500, anchor: "middle" })}</g>`;
}
