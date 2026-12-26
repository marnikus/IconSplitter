// drawingmark.ts — a drawing in a few letters: the first 16 of its SVG text's sha256 (2026-12-26). The database says it of
// every icon it has (icons/saved), an icon's export record has the whole hash of the SVG it was made of, and a sheet's record
// names the drawings on it — so finished files that are older than a drawing are known without reading one. Pure.
import { drawnIcons, type FinalArtboard } from "../svgBuilder/artboards";
import { sha256HexText } from "../upload/hash";

export const MARK_LETTERS = 16;

/** Icon id → the mark of the drawing an artboard's files are made of; its banner's icon too. */
export async function drawingsOf(artboard: Pick<FinalArtboard, "placedIds" | "heroIconId">, svgTexts: Readonly<Record<string, string>>): Promise<Record<string, string>> {
  const ids = drawnIcons(artboard).filter((id) => (svgTexts[id] ?? "") !== "");
  return Object.fromEntries(await Promise.all(ids.map(async (id) => [id, (await sha256HexText(svgTexts[id])).slice(0, MARK_LETTERS)] as const)));
}
