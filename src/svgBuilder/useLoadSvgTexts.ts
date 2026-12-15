// useLoadSvgTexts.ts — reads the SVG texts the builder draws with: the stage's
// icons, the listed artboards' and the stage strip's pictures, the template
// sample (useBuilderComputed.ts). Hundreds of artboards mean thousands of icon
// files, so the read is a FileLoad (RULE 28, lib/fileload, 2026-12-15): while it
// runs, the top of the app says "Loading icons for the previews · N of M".
// One failing read never stalls every picture: it counts as an unreadable icon ("").
import { useEffect } from "react";
import { beginFileLoad } from "../lib/fileload";
import type { BuilderModel } from "./model";
import type { AssetRepository } from "./repository";

/** A read that is over this fast shows nothing (cached icons, a single artboard). */
export const PREVIEW_LOAD_DELAY_MS = 250;

export function useLoadSvgTexts(
  repository: AssetRepository | null, placedIds: readonly string[],
  texts: Readonly<Record<string, string>>, patch: (value: Partial<BuilderModel>) => void,
): void {
  useEffect(() => {
    if (repository === null) return;
    const missing = placedIds.filter((id) => texts[id] === undefined);
    if (missing.length === 0) return;
    let alive = true;
    const load = missing.length > 1 ? beginFileLoad("builder", "Loading icons for the previews", { total: missing.length, delayMs: PREVIEW_LOAD_DELAY_MS }) : null;
    const read = async (id: string) => {
      const text = await repository.readSvg(id).catch(() => null) ?? "";
      load?.settle();
      return [id, text] as const;
    };
    void Promise.all(missing.map(read)).then((entries) => {
      load?.end();
      if (alive) patch({ svgTexts: { ...texts, ...Object.fromEntries(entries) } });
    });
    return () => { alive = false; load?.end(); };
  }, [repository, placedIds, texts, patch]);
}
