// naming.ts — pure naming rules for batch processing (spec §4, §5).
// Owns: the marker in the name of a processed image, its parse, reference
// derivation, split folder/image names, variation suffixes, batch path layout.
// No IO, no browser APIs (RULE 3).

/** Every name the app makes carries this (2026-12-26, docs/current/sor/topics/name-marker.md; user: "do not use _AI suffix in name in whole APP any more"). */
export const NAME_MARK = "_0B";
/** What it was before: read for ever, written never. */
const OLD_MARK = "_AI";

export interface AiName {
  base: string; // without the marker and without extension
  suffix: string; // numeric tail after the marker: "" | "_7" | "_9_01" (batch outputs)
  ext: string; // includes the dot, original case
}

const AI_RE = new RegExp(`^(.+)(?:${NAME_MARK}|${OLD_MARK})((?:_\\d+)*)(\\.[A-Za-z0-9]+)$`, "i");
/** The same on a name without extension, where a version may follow, and after a number a style (`fog_0B_v2`, `fog_0B_7_04`, `fog_0B_03_v3_colored_wiggle_v2`). */
const STEM_RE = new RegExp(`^(.*)(?:${NAME_MARK}|${OLD_MARK})((?:_v?\\d+)*|(?:_v?\\d+)+_.+)$`, "i");
const IMAGE_EXTS = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".svg"];

/** Parses `name_0B.ext` / `name_0B_7.ext` / `name_0B_9_01.ext`, and the same with the old marker; null when not eligible. */
export function parseAiName(fileName: string): AiName | null {
  const m = AI_RE.exec(fileName);
  if (!m) return null;
  return { base: m[1], suffix: m[2], ext: m[3] };
}

/** The name of an icon's processed image, or of what is made from it: `fog` + `_9_01` + `.png` -> `fog_0B_9_01.png`. */
export const markedName = (base: string, suffix: string, ext: string): string => `${base}${NAME_MARK}${suffix}${ext}`;

/** The name without its marker (`fog_0B_v2` -> `fog_v2`); one without a marker, or with a word right behind it, stays as it is. */
export function withoutMark(stem: string): string {
  const m = STEM_RE.exec(stem);
  return m === null ? stem : `${m[1]}${m[2]}`;
}

/** Every start a file of this icon may have, the new marker first. */
export const markedStems = (base: string): string[] => [NAME_MARK, OLD_MARK].map((mark) => `${base}${mark}`);

const NEW_ANYWHERE = new RegExp(`${NAME_MARK}(?![A-Za-z0-9])`, "gi");
/** A path as an icon's id reads it: `fog_0B` counts as `fog_AI`, so files and folders renamed to the new marker keep every id. */
export const idPath = (path: string): string => path.replace(NEW_ANYWHERE, OLD_MARK);

/** Where the same file was before the new marker (`a/fog_0B_01.svg.json` -> `a/fog_AI_01.svg.json`); null when its name has no new marker. */
export function olderPath(relPath: string): string | null {
  const at = relPath.lastIndexOf("/") + 1, name = relPath.slice(at);
  const m = new RegExp(`^(.+)${NAME_MARK}((?:_\\d+)*\\..+)$`).exec(name);
  return m === null ? null : `${relPath.slice(0, at)}${m[1]}${OLD_MARK}${m[2]}`;
}

/** Eligible = parseable AI name with an image extension. */
export function isEligibleImage(fileName: string): boolean {
  const p = parseAiName(fileName);
  return p !== null && isImageExt(p.ext);
}

export function isImageExt(ext: string): boolean {
  return IMAGE_EXTS.includes(ext.toLowerCase());
}

/** This app's own versioned output (`X_0B_v2.svg`) — an artifact, not a source. */
export function isVersionArtifact(fileName: string): boolean {
  const m = /^(.*)_v\d+\.svg$/i.exec(fileName);
  return m !== null && parseAiName(`${m[1]}.svg`) !== null;
}

/** Reference image file name for a parsed AI name (spec §4). */
export function referenceName(n: AiName): string {
  return `${n.base}${n.ext}`;
}

/** File name without extension (folder name for split results, spec §5), always with the new marker: everything after the split inherits it. */
export function splitFolderName(sourceFile: string): string {
  const parsed = parseAiName(sourceFile);
  if (parsed !== null) return markedName(parsed.base, parsed.suffix, "");
  const i = sourceFile.lastIndexOf(".");
  return i > 0 ? sourceFile.slice(0, i) : sourceFile;
}

/** Split image file name: `<folder>_<NN>.png`, padded (spec §5). */
export function splitImageName(folder: string, index: number): string {
  return `${folder}_${pad2(index)}.png`;
}

/** Variation suffix `_v02…` appended when needed; v<=1 leaves name untouched. */
export function withVariation(folder: string, v: number): string {
  return v <= 1 ? folder : `${folder}_v${pad2(v)}`;
}

/** `YYYY-MM/YYYY-MM-DD` batch path from a date (spec §5; 2026-10-16: a run is
 *  a DAY — extra exports the same day land in the same day folder). */
export function batchPath(d: Date): string {
  const m = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
  return `${m}/${m}-${pad2(d.getDate())}`;
}

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}
