// artboarddata.ts — what "Get data" needs to know of each Final artboard beside the artboard (2026-12-29,
// svgBuilder/getdatarows.ts `artboardDataRows`): the upload name its files carry, its cells, its folder on
// 📁 Folders only (🗄 Database keeps no folder: no path), and which files the builder makes.
import { cellsOn } from "../lib/svgBuilder/artboardcells";
import type { FinalArtboard } from "../lib/svgBuilder/artboards";
import type { SheetTemplate } from "../lib/svgBuilder/templates";
import { artboardWorkName } from "./actions/artboardrename";
import { wantedStemOf } from "./actions/sheetmake";
import { builderFormats } from "./formatstore";
import type { ArtboardDataFacts } from "./getdatarows";

interface Lists { artboards: readonly FinalArtboard[]; templates: readonly SheetTemplate[]; libraryRepo: unknown }

export function artboardFactsOf(b: Lists): (a: FinalArtboard) => ArtboardDataFacts {
  const formats = builderFormats(), database = b.libraryRepo !== null;
  return (a) => {
    const template = b.templates.find((t) => t.id === a.templateId);
    return {
      stem: wantedStemOf(a, artboardWorkName(a, b.artboards, b.templates)),
      cells: template === undefined ? a.placedIds.length : cellsOn(template, a),
      folder: database ? null : a.folder,
      formats: { svg: formats.includeSvg, png: formats.includeJpeg },
    };
  };
}
