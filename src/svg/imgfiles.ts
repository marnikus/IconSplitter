// imgfiles.ts — the AI source images that live beside a pair (2026-11-02).
// Owns: listing the PNGs of the pair's folder AND of its
// "AI source regeneration versions" folder, and proving a file really is a PNG
// before the pair file records it. The pair file itself is read and written by
// selection/pairstore + lib/pairmeta, so this module never guesses at it.

import type { DirHandleLike } from "../lib/fs";
import { resolveFile } from "../selection/handles";
import { imageRegenDir } from "../lib/svgimgreg";
import type { ScannedImage } from "../lib/imgimport";

const PNG_SUFFIX = ".png";
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function join(dirPath: string, name: string): string {
  return dirPath === "" ? name : `${dirPath}/${name}`;
}

/**
 * Every PNG this pair's folder holds: the ones next to the AI image (an earlier
 * build's, another tool's, the pre-split original) and the regenerations in the
 * app's own version folder. Nothing is read here — only names and paths.
 */
export async function listPairImages(namesIn: (dirPath: string) => Promise<string[] | null>, dirPath: string): Promise<ScannedImage[]> {
  const regenDir = imageRegenDir(dirPath);
  const [own, versions] = await Promise.all([namesIn(dirPath), namesIn(regenDir)]);
  return [...namesOf(own ?? [], dirPath), ...namesOf(versions ?? [], regenDir)];
}

function namesOf(names: readonly string[], dirPath: string): ScannedImage[] {
  return names.filter((n) => n.toLowerCase().endsWith(PNG_SUFFIX)).map((name) => ({ name, path: join(dirPath, name) }));
}

/** A file proved to be a PNG, with its own modification time in epoch ms (null when the browser hides it). */
export interface ProvedPng { time: number | null }

/**
 * Proves a file by its first bytes — never "it has a .png name" — and hands back
 * its own time, so registering a found image does not date it by the click
 * (2026-11-02). Only those bytes are read: the picture itself can be megabytes on
 * a cloud-synced drive (2026-12-24). Null: gone, unreadable, or not a PNG.
 */
export async function provePng(root: DirHandleLike, relPath: string): Promise<ProvedPng | null> {
  const fh = await resolveFile(root, relPath);
  if (fh === null) return null;
  try {
    const file = await fh.getFile();
    const head = new Uint8Array(await file.slice(0, PNG_MAGIC.length + 1).arrayBuffer());
    if (head.length <= PNG_MAGIC.length || !PNG_MAGIC.every((byte, i) => head[i] === byte)) return null;
    const at = file.lastModified;
    return { time: Number.isFinite(at) && at > 0 ? at : null };
  } catch {
    return null;
  }
}

/** True only for a file whose bytes start like a PNG. */
export async function isReadablePng(root: DirHandleLike, relPath: string): Promise<boolean> {
  return (await provePng(root, relPath)) !== null;
}
