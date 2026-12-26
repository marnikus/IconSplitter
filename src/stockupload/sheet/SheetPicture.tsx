// SheetPicture.tsx — a package without an SVG in the Upload tab's grid (2026-12-26): its JPG or PNG, made small once. A
// stock picture has 15 megapixels, 60 MB each when the browser keeps it whole, so only the small copy stays.
import { useEffect, useRef } from "react";
import { readBytesAt, type DirHandleLike } from "../../lib/fs";
import { createLimiter } from "../../lib/limiter";
import type { ExportedFileRef } from "../../lib/stockupload/types";

/** Whole pictures in memory at a time. */
const inTurn = createLimiter(4);

export interface SheetPictureProps { rootRef: { current: DirHandleLike | null }; rootToken: number; file: ExportedFileRef; width: number }

/** Twice the box's width: sharp on a screen with small pixels, and when the sheet is magnified a little. */
async function smallCopy(root: DirHandleLike, file: ExportedFileRef, width: number): Promise<ImageBitmap | null> {
  const bytes = await readBytesAt(root, file.relPath);
  if (!bytes) return null;
  const blob = new Blob([bytes as BlobPart], { type: file.ext === "png" ? "image/png" : "image/jpeg" });
  return createImageBitmap(blob, { resizeWidth: Math.round(width * 2), resizeQuality: "medium" });
}

export default function SheetPicture({ rootRef, rootToken, file, width }: SheetPictureProps) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const root = rootRef.current;
    if (root === null || typeof createImageBitmap !== "function") return undefined;
    let gone = false;
    void inTurn(async () => (gone ? null : smallCopy(root, file, width))).then((small) => {
      const node = canvas.current;
      if (small === null || gone || node === null) return;
      node.width = small.width; node.height = small.height;
      node.getContext("2d")?.drawImage(small, 0, 0);
      small.close();
    }, () => undefined); // it cannot be read: the box stays empty, the row says why
    return () => { gone = true; };
  }, [rootRef, rootToken, file, width]);
  return <canvas ref={canvas} className="svg-sheet-picture" />;
}
