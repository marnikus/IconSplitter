// library/iconparts.ts — one SVG version or AI picture of an icon changed inside the database (2026-12-30,
// docs/current/sor/library-db-icon-parts.md; tools/bridge/library/iconparts.mjs). `seq` is the change's line in the database's
// journal: Undo and Redo name it. Nothing here throws: a refusal is an answer with its reason.
import { isRecord } from "../isrecord";
import { ask } from "./client";

export interface PartChange { id: string; seq: number | null }

/** The AI picture the icon is made from: a regenerated one by its number, null = the original. */
export const choosePicture = (id: string, version: number | null, base?: string) => ask<PartChange>("/library/icons/source", { id, version }, base);
/** A version leaves the icon; `show`: the one shown in its place, when it is the current one. */
export const takeOutVersion = (id: string, version: number, show: number | null, base?: string) =>
  ask<PartChange>("/library/icons/part-out", { id, kind: "svg", name: version, ...(show === null ? {} : { show }) }, base);
/** An AI picture leaves the icon; `path`: as the database keeps it. */
export const takeOutPicture = (id: string, path: string, base?: string) => ask<PartChange>("/library/icons/part-out", { id, kind: "picture", name: path }, base);
/** Another PNG in the place of an AI picture; `seq` null = it is the very same picture. */
export const replacePicture = (id: string, path: string, base64: string, base?: string) => ask<PartChange>("/library/icons/picture-put", { id, path, base64 }, base);
export const undoChange = (seq: number, back: boolean, base?: string) => ask<{ id: string }>("/library/icons/part-step", { seq, back }, base);

/** One side of an "iconParts" Undo step; `picture`: the AI picture whose previews are drawn again. */
export interface PartUndo { seq: number; back: boolean; picture?: string }
/** RULE 13: it comes from the store. */
export function parsePartUndo(value: unknown): PartUndo | null {
  if (!isRecord(value) || !Number.isInteger(value.seq) || typeof value.back !== "boolean") return null;
  return { seq: Number(value.seq), back: value.back, ...(typeof value.picture === "string" ? { picture: value.picture } : {}) };
}
