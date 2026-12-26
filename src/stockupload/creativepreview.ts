// creativepreview.ts — the two pictures a buyer sees first on Creative Market, both 1820 × 1214 JPG: the whole artboard as
// it is, in the middle, with white around it (user, 2026-12-27: "just add white bg on backwards"), and the drawing on
// white (previewsvg.ts). Drawn from the SVG, sent, and kept nowhere.

import { CREATIVE_PREVIEW } from "../lib/stockupload/creativemarket";
import { artboardOf, onWhite } from "../lib/stockupload/previewsvg";
import { rasterizeJpeg, withIntrinsicSize } from "../lib/upload/raster";

const { width, height } = CREATIVE_PREVIEW;

/** The drawing in the middle of a picture of the preview's size, in its own proportions; what lies outside its artboard is cut. */
function framed(root: Element): string {
  const art = artboardOf(root), scale = Math.min(width / art.width, height / art.height), w = art.width * scale, h = art.height * scale;
  root.setAttribute("x", String((width - w) / 2));
  root.setAttribute("y", String((height - h) / 2));
  const inner = withIntrinsicSize(new XMLSerializer().serializeToString(root), w, h);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${inner}</svg>`;
}

/** First as it is, then on white. */
export function framedPair(svg: string, sheet: boolean): string[] {
  const root = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
  // Without a viewBox a drawing would be cut instead of fitted.
  if (!root.hasAttribute("viewBox")) { const art = artboardOf(root); root.setAttribute("viewBox", `0 0 ${art.width || width} ${art.height || height}`); }
  root.removeAttribute("preserveAspectRatio");
  const plain = root.cloneNode(true) as Element;
  onWhite(plain, { sheet, frame: CREATIVE_PREVIEW });
  return [framed(root), framed(plain)];
}

/** Both JPGs, or null when the SVG cannot be drawn. */
export async function drawCreativePreviews(svg: string, sheet: boolean): Promise<Uint8Array[] | null> {
  const jpgs: Uint8Array[] = [];
  for (const picture of framedPair(svg, sheet)) {
    const drawn = await rasterizeJpeg(picture, { width, height, quality: 0.92, background: "#ffffff" });
    if (!drawn.ok) return null;
    jpgs.push(drawn.jpeg);
  }
  return jpgs;
}
