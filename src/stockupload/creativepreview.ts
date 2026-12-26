// creativepreview.ts — the two pictures a buyer sees first on Creative Market, both 1820 × 1214 JPG with the whole
// artboard in the middle: as it is, and on white (previewsvg.ts). Drawn from the SVG, sent, and kept nowhere.

import { CREATIVE_PREVIEW } from "../lib/stockupload/creativemarket";
import { artboardOf, fillFrame, onWhite, pageColour } from "../lib/stockupload/previewsvg";
import type { ExportRecord } from "../lib/upload/export";
import { rasterizeJpeg, withIntrinsicSize } from "../lib/upload/raster";
import { flattenColor } from "../lib/upload/settings";

const { width, height } = CREATIVE_PREVIEW;
const WHITE = "#ffffff";

export interface FramedDrawing { svg: string; /** What lies around the artboard. */ background: string }

/** The drawing in the middle of a frame of the preview's size, in its own proportions. */
function framed(root: Element): string {
  fillFrame(root, CREATIVE_PREVIEW);
  const inner = withIntrinsicSize(new XMLSerializer().serializeToString(root), width, height);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${inner}</svg>`;
}

/** First as it is, then on white. */
export function framedPair(svg: string, { sheet, background }: { sheet: boolean; background: string }): FramedDrawing[] {
  const root = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  // Without a viewBox a drawing would be cut instead of fitted.
  if (!root.hasAttribute("viewBox")) { const art = artboardOf(root); root.setAttribute("viewBox", `0 0 ${art.width || width} ${art.height || height}`); }
  root.removeAttribute("preserveAspectRatio");
  const plain = root.cloneNode(true) as Element;
  onWhite(plain, sheet);
  return [{ svg: framed(root), background: pageColour(root) ?? background }, { svg: framed(plain), background: WHITE }];
}

/** Both JPGs, or null when the SVG cannot be drawn. */
export async function drawCreativePreviews(svg: string, record: ExportRecord, sheet: boolean): Promise<Uint8Array[] | null> {
  const jpgs: Uint8Array[] = [];
  for (const { svg: picture, background } of framedPair(svg, { sheet, background: flattenColor(record.settings.effective.background) })) {
    const drawn = await rasterizeJpeg(picture, { width, height, quality: 0.92, background });
    if (!drawn.ok) return null;
    jpgs.push(drawn.jpeg);
  }
  return jpgs;
}
