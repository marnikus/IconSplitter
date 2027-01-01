// actions/sheetmake.ts — an artboard's files from its SAVED state, before they go anywhere (split from sheetexport.ts
// 2026-12-25, when 🗄 Save to DB began to make them too): its composed SVG, the settings and converter that shape its
// package, the name its files want, and the key of what it is made from (lib/svgBuilder/sheetstate.ts).
import { artboardConfig, type FinalArtboard } from "../../lib/svgBuilder/artboards";
import { composeSheet } from "../../lib/svgBuilder/compose";
import { computeLayout } from "../../lib/svgBuilder/layout";
import { sheetStateOf } from "../../lib/svgBuilder/sheetstate";
import type { SheetTemplate } from "../../lib/svgBuilder/templates";
import type { BuilderIconAsset, SheetDocument } from "../../lib/svgBuilder/types";
import type { ConvertResult, EpsConverterId, EpsConvertInput } from "../../lib/upload/epsconv/types";
import { converterOf } from "../../lib/upload/epsconv/registry";
import { jpegWorkersAvailable, poolSize } from "../../lib/upload/jpegworker";
import type { UploadSettings } from "../../lib/upload/settings";
import { effectiveExportStem } from "../../lib/upload/uploadname";
import { loadBridgeConfig } from "../../upload/configstore";
import { loadUploadSettings } from "../../upload/settingsstore";
import { getUploadName } from "../../upload/uploadnamestore";
import type { BuilderModel } from "../model";
import { builderFormats, loadBuilderFormats } from "../formatstore";

/**
 * The settings the builder's package reads (2026-11-19): the SVG to upload tab's
 * visual defaults (stroke, background, artboard…) under the builder's OWN
 * format store, so the Export settings dialog shapes the package at once. One
 * owner, so the test of that wiring cannot drift from the export.
 */
export function sheetSettings(): UploadSettings {
  return { ...loadUploadSettings().defaults, ...loadBuilderFormats() };
}

/** 🗄 Save to DB: always both files, and no picture: the Upload tab draws one when it is needed. */
export const sheetDbSettings = (): UploadSettings => ({ ...sheetSettings(), includeSvg: true, includeEps: true, includeJpeg: false });

export function sheetExportLanes(settings: UploadSettings): number {
  return settings.epsConverter === "inkscape" || !jpegWorkersAvailable() ? 1 : poolSize();
}

export const epsOf = (converter: EpsConverterId, signal?: AbortSignal) => (input: EpsConvertInput): Promise<ConvertResult> =>
  converterOf(converter).convert(input, { bridgeUrl: loadBridgeConfig().url, fetch: (url, init) => globalThis.fetch(url, init) }, signal);

/** The name an artboard's files want: its own upload name, else its sheet's working name. */
export const wantedStemOf = (artboard: FinalArtboard, workName: string): string => effectiveExportStem(workName, artboard.uploadName ?? getUploadName(artboard.id));

/** What sheets are made from: the lists and the icons — the builder's own, or the database's as they are now (sheetfollower.ts). */
export interface SheetSource {
  assets: readonly BuilderIconAsset[];
  model: Pick<BuilderModel, "artboards" | "templates" | "prompt" | "gemini" | "seed" | "recipe">;
}

interface OneSheet { ctx: Pick<SheetSource, "assets">; artboard: FinalArtboard; template: SheetTemplate }

export function sheetDocumentOf({ ctx, artboard, template }: OneSheet, svgTexts: Record<string, string>): SheetDocument {
  const config = artboardConfig(template, artboard);
  return composeSheet({ config, layout: computeLayout(config), assets: ctx.assets, placedIds: artboard.placedIds, svgTexts, metadata: artboard.metadata });
}

export const sheetKeyOf = ({ ctx, artboard, template }: OneSheet, name: string): string =>
  sheetStateOf({ artboard, template, assets: ctx.assets, formats: builderFormats(), name });
