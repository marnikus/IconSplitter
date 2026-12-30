// clipboardread.ts — what 📋 Paste takes from the clipboard (2026-11-17; its own file since 2026-12-30): SVG code or a PNG image,
// or the honest reason there is none. Used on 📁 Folders (pasteoverwrite.ts) and on 🗄 Database (databaseparts.ts).
import { validateSvg } from "../lib/svgvalidate";

export interface Payload { blob: Blob | null; why: string | null }

/** The clipboard's PNG item — or the honest reason there is none. */
export async function clipboardPng(): Promise<Payload> {
  const clip = navigator.clipboard as (Clipboard & { read?: () => Promise<ClipboardItem[]> }) | undefined;
  if (clip?.read === undefined) return { blob: null, why: "this browser cannot read images from the clipboard" };
  let items: ClipboardItem[];
  try { items = await clip.read(); } catch { return { blob: null, why: "the clipboard refused to be read" }; }
  const item = items.find((i) => [...i.types].includes("image/png"));
  if (item !== undefined) return { blob: await item.getType("image/png"), why: null };
  const other = items.flatMap((i) => [...i.types]).find((t) => t.startsWith("image/"));
  return { blob: null, why: other === undefined ? "the clipboard holds no PNG image — copy an image first" : `the clipboard holds ${other}, not a PNG image` };
}

/** The clipboard's SVG code, past the same gate a generated version passes. */
export async function clipboardSvg(): Promise<Payload> {
  const text = (await navigator.clipboard?.readText?.()) ?? "";
  if (text.trim() !== "") {
    const check = validateSvg(text);
    return check.ok ? { blob: new Blob([text], { type: "image/svg+xml" }), why: null }
      : { blob: null, why: `the pasted code is not a usable SVG — ${check.errors[0] ?? "invalid"}` };
  }
  const held = await clipboardPng();
  return held.blob !== null ? { blob: null, why: "the clipboard holds an image, not SVG code" } : { blob: null, why: "the clipboard is empty" };
}
