// shutterstock.ts — what the "Shutterstock submit" run gets from the app (2026-12-23):
// the category, and for every icon of the open list its title and keywords. Shutterstock
// reads nothing of them from our EPS files, so the robot types them into its form. Pure.

import { realNameOf } from "./gettywebnames";
import { hasUploadMetadata } from "./metadatagate";
import { combinedTitle } from "./sendmeta";
import type { ExportedItem } from "./types";

/** Shutterstock's own category names, in English: the robot picks them by name. */
export const SHUTTER_CATEGORIES: readonly string[] = [
  "Abstract", "Animals/Wildlife", "Arts", "Backgrounds/Textures", "Beauty/Fashion", "Buildings/Landmarks", "Business/Finance", "Celebrities", "Education",
  "Food and drink", "Healthcare/Medical", "Holidays", "Industrial", "Interiors", "Miscellaneous", "Nature", "Objects", "Parks/Outdoor", "People", "Religion",
  "Science", "Signs/Symbols", "Sports/Recreation", "Technology", "Transportation", "Vintage",
];
export const SHUTTER_DEFAULT = "Objects";

export interface ShutterFile { name: string; description: string; keywords: string[] }
/** `vision`: the robot reads the page from its picture and works with a mouse, instead of using the page's code. */
export interface ShutterWant { category: string; files: ShutterFile[]; stopBeforeSubmit: boolean; vision: boolean }

/** Shutterstock's limits: words it wants at least, letters it takes at most. */
const MIN_WORDS = 5;
const MAX_LETTERS = 1024;

function cut(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length <= MAX_LETTERS ? clean : clean.slice(0, MAX_LETTERS + 1).replace(/\s*\S*$/, "");
}

/** Shutterstock has one text only: the title, with the description behind it when that is wanted or the title is too short. */
function descriptionOf(title: string, description: string, combine: boolean): string {
  const short = title.trim().split(/\s+/).length < MIN_WORDS;
  return cut(combine || short ? combinedTitle(title, description) : title);
}

const sameTexts = (a: ShutterFile, b: ShutterFile): boolean => a.description === b.description && a.keywords.join() === b.keywords.join();

/**
 * One entry per exported EPS or JPG with accepted metadata. A name that two icons share
 * with different texts is left out: nobody could tell which of them was uploaded.
 */
export function shutterFilesOf(items: readonly ExportedItem[], combine: boolean): ShutterFile[] {
  const byName = new Map<string, ShutterFile | null>();
  for (const item of items) {
    if (!hasUploadMetadata(item)) continue;
    const meta = item.record.metadata!;
    const texts = { description: descriptionOf(meta.title, meta.description, combine), keywords: meta.tags.map((t) => t.trim()).filter((t) => t !== "") };
    for (const ref of [item.files.eps, item.files.raster]) {
      if (ref === null) continue;
      const file = { name: realNameOf(ref.fileName), ...texts }, key = file.name.toLowerCase(), other = byName.get(key);
      byName.set(key, other === undefined || (other !== null && sameTexts(other, file)) ? file : null);
    }
  }
  return [...byName.values()].filter((file) => file !== null);
}
