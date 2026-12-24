// VariantGrid.tsx — the AI-source variants as tiles (2026-12-03, user): the
// tiles, the popover and the keys are VariantTiles', the picture is each
// variant's own image. A click accepts that variant as the main source — the
// same onMain owner as the version chips, and each tile keeps the chip's testid
// and data-active. The big tile reports its image's pixels, which set the box.

import { useCallback } from "react";
import type { DirHandleLike } from "../lib/fs";
import { useImageUrl } from "./useimageurl";
import VariantTiles, { type Variant, type VariantPlace } from "./VariantTiles";

export type { Variant } from "./VariantTiles";

export interface VariantGridProps {
  rootRef: { current: DirHandleLike | null };
  id: string;
  variants: Variant[];
  selected: string;
  box: { width: number; height: number };
  onPick: (version: number | null) => void;
  onDims: (d: { w: number; h: number }) => void;
}

const titleOf = (v: Variant, active: boolean) =>
  (active ? "The AI source in use — click to accept it again" : `Accept ${v.label} as the AI source`);

export default function VariantGrid({ rootRef, onDims, ...grid }: VariantGridProps) {
  const art = useCallback((v: Variant, place: VariantPlace) => (
    <VariantImage rootRef={rootRef} path={v.path} alt={place === "popover" ? `${v.label} — large preview` : v.label}
      onDims={place === "big" ? onDims : undefined} />
  ), [rootRef, onDims]);
  return <VariantTiles {...grid} ids="svg-ai" what="AI source variants" titleOf={titleOf} art={art} />;
}

interface ImageProps { rootRef: VariantGridProps["rootRef"]; path: string; alt: string; onDims?: VariantGridProps["onDims"] }

function VariantImage({ rootRef, path, alt, onDims }: ImageProps) {
  const url = useImageUrl(rootRef, path);
  if (url === null) return null;
  return (
    <img src={url} alt={alt} loading="lazy" draggable={false}
      onLoad={onDims ? (e) => { const t = e.currentTarget; if (t.naturalWidth > 0) onDims({ w: t.naturalWidth, h: t.naturalHeight }); } : undefined} />
  );
}
