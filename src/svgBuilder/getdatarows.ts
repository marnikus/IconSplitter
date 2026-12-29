// getdatarows.ts — the SVG builder for "Get data": its placed icons (2026-11-10): the approved SVG file and its
// path — the builder only reads approved SVGs; and (2026-12-29, user: "add get data btn feature - same as using in
// other tabs already") its Final artboards: the files its upload name carries, their path once they are on disk,
// and its metadata state · exported or not · a problem (the rule of Problems first).

import type { DataFile, DataRow } from "../lib/getdata";
import { fileOf } from "../lib/getdata";
import type { FinalArtboard } from "../lib/svgBuilder/artboards";
import { artboardProblem } from "../lib/svgBuilder/artboardfilter";
import type { BuilderIconAsset } from "../lib/svgBuilder/types";

export function builderDataRows(assets: readonly Pick<BuilderIconAsset, "id" | "svgPath" | "svgName">[], placed: readonly string[]): DataRow[] {
  const on = new Set(placed);
  return assets.filter((a) => on.has(a.id)).map((a) => ({ svg: fileOf(a.svgPath) ?? { name: a.svgName, path: "" }, png: null, status: ["Approved"] }));
}

/** What an artboard's row needs beside the artboard. */
export interface ArtboardDataFacts {
  /** The upload file stem its files carry (or will carry): `wantedStemOf`. */
  stem: string;
  /** The cells its picture draws (`cellsOn`), for its problem. */
  cells: number;
  /** Its folder under the sheets folder on 📁 Folders; null on 🗄 Database or before it was saved — then no path. */
  folder: string | null;
  /** Which files the builder makes: SVG, and PNG (its raster switch). */
  formats: { svg: boolean; png: boolean };
}

const META_WORDS: Record<string, string> = { draft: "Metadata draft", edited: "Metadata edited", invalid: "Metadata invalid", accepted: "Metadata accepted" };
const PROBLEM_WORDS = ["Empty cell of a deleted icon", "Texts did not pass"];

function artboardStatus(a: FinalArtboard, cells: number): string[] {
  const problem = PROBLEM_WORDS[artboardProblem(a, cells)];
  return [META_WORDS[a.metadata?.state ?? ""] ?? "No metadata", a.exportedAt !== null ? "Exported" : "Not exported", ...(problem === undefined ? [] : [problem])];
}

/** One of its files: the name always, the path only once it is on disk in a known folder. */
function artboardFile(a: FinalArtboard, f: ArtboardDataFacts, ext: "svg" | "png"): DataFile {
  const name = `${f.stem}.${ext}`;
  return { name, path: a.exportedAt !== null && f.folder !== null ? `${f.folder}/export/${name}` : "" };
}

/** The checked artboards in the order given (the list's); an id not in the list is skipped. */
export function artboardDataRows(artboards: readonly FinalArtboard[], scope: readonly string[], factsOf: (a: FinalArtboard) => ArtboardDataFacts): DataRow[] {
  const byId = new Map(artboards.map((a) => [a.id, a]));
  return scope.flatMap((id) => {
    const a = byId.get(id);
    if (a === undefined) return [];
    const f = factsOf(a);
    return [{ svg: f.formats.svg ? artboardFile(a, f, "svg") : null, png: f.formats.png ? artboardFile(a, f, "png") : null, status: artboardStatus(a, f.cells) }];
  });
}
