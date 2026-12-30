// SvgThumbs.tsx — the two previews of one row (prompt §2/§16): the approved AI
// image the generation starts from, and the SVG version the row shows beside it.
// The AI side is an object URL cached per path for the session; the SVG side
// (SvgSide) is the saved document, rendered INLINE by SvgPreview — parsed,
// sanitized and fitted there, never written back to disk — on the background
// colour the user chose (lib/svgbackground), so the document is never modified.
//
// The pair is laid out by the shared PairedThumbs and sized by the shared zoom
// rule (I-55), which is what makes this tab and Selection V2 zoom identically:
// each side gets the box its OWN ratio asks for at the slider's height, so
// neither is stretched, capped or cut. Under the previews sits one strip with
// ONE cell per preview slot, in the slots' own order and width (2026-11-17):
// the AI-source strip (AiSourceBar, 2026-10-19: in flight, version chips, last
// failure) under the AI-source preview it switches, the SVG bar (Edit + the
// SVG version chips) under the SVG preview, and an empty cell where a Base ·
// Stroke preview has no versions of its own — a chip set can never land under
// a preview it does not belong to, whatever the number of previews. With the
// Variants list on Grid the choices are tiles inside the preview instead of
// chips: useAiMedia here, SvgSide for the SVG versions.

import { aiCorner, Corner, mainVersionOf } from "./previewtrash";
import { memo, useCallback, useMemo, useState, type ReactNode } from "react";
import type { PreviewBackground } from "../lib/svgbackground";
import type { DirHandleLike } from "../lib/fs";
import { zoomBox } from "../lib/zoom";
import PairedThumbs, { type PreviewSlot } from "../ui/PairedThumbs";
import { lastImageFailure, mainImageOf } from "../lib/svgimgreg";
import { useImageUrl } from "./useimageurl";
import { PairBars } from "./svgeditslot";
import { useSvgSide } from "./SvgSide";
import type { SvgRow } from "./types";
import { useVariantView } from "../ui/variantview";
import VariantGrid from "./VariantGrid";
import { selectedVariantKey, showsAiSource, variantsOf } from "./aivariants";

export interface SvgThumbsProps {
  rootRef: { current: DirHandleLike | null };
  /** Bumped by every pick and scan: no preview may outlive its folder. */
  rootToken: number;
  row: SvgRow;
  thumb: number;
  bg: PreviewBackground;
  /** The AI-source strip's actions; absent = no strip under the pair. */
  aiActions?: AiBarActions;
  /** Shows a recorded SVG version (the dialog's preferVersion); absent = no SVG chips. */
  onPreferSvg?: (id: string, version: number) => void;
}

interface Dims {
  w: number;
  h: number;
}

function SvgThumbsView({ rootRef, rootToken, row, thumb, bg, aiActions, onPreferSvg }: SvgThumbsProps) {
  // The AI side shows the MAIN image — the same file the SVG generation reads (RC8).
  const hasAi = showsAiSource(row), ai = useImageUrl(rootRef, hasAi ? mainImageOf(row.meta, row.source.relPath) : ""); // the database may have no picture
  const baseAi = useImageUrl(rootRef, row.baseAiPath ?? "");
  const id = row.source.id;
  const [aiNat, setAiNat] = useState<Dims | null>(null);
  const aiBox = zoomBox(thumb, aiNat);
  const { aiBar, media } = useAiMedia({ rootRef, row, aiActions, box: aiBox, onDims: setAiNat });
  const svgSide = useSvgSide({ rootRef, rootToken, row, thumb, bg, onPreferSvg });
  const sides: PreviewSide[] = !hasAi ? [svgSide] : [...(row.baseAiPath ? [baseSide(row, id, aiBox, baseAi)] : []),
    aiSide({ row, id, box: aiBox, url: ai, onDims: setAiNat, bar: aiBar, media }),
    svgSide];
  return (
    <div className="svg-pair-with-bar">
      <PairedThumbs slots={sides.map((s) => s.slot)} />
      <PairBars cells={sides.map((s) => ({ width: s.slot.width, children: s.bar }))} />
    </div>
  );
}

export default memo(SvgThumbsView);

interface AiMediaArgs { rootRef: SvgThumbsProps["rootRef"]; row: SvgRow; aiActions?: AiBarActions; box: { width: number; height: number }; onDims: (d: Dims) => void }

/** The AI side's strip and media: the variant grid (2026-12-03) replaces the single preview + chips when chosen and there is a choice. */
function useAiMedia({ rootRef, row, aiActions, box, onDims }: AiMediaArgs): { aiBar: ReactNode; media: ReactNode } {
  const variants = useMemo(() => variantsOf(row), [row]);
  const grid = useVariantView() === "grid" && aiActions !== undefined && variants.length > 1;
  const aiBar = useMemo(() => (aiActions === undefined ? null : <AiSourceBar row={row} ai={aiActions} chips={!grid} />), [row, aiActions, grid]);
  const id = row.source.id;
  const media = grid && aiActions ? <VariantGrid rootRef={rootRef} id={id} variants={variants} selected={selectedVariantKey(row)}
    box={box} onPick={(v) => aiActions.onMain(id, v)} onDims={onDims} /> : undefined;
  return { aiBar, media };
}

/** A preview slot together with the bar cell that sits under it. */
interface PreviewSide {
  slot: PreviewSlot;
  /** The strip under this preview; null = this preview has no versions to switch. */
  bar: ReactNode;
}

/** The Base · Stroke side: the base line-stroke image, no versions of its own. */
function baseSide(row: SvgRow, id: string, box: { width: number; height: number }, url: string | null): PreviewSide {
  return {
    slot: { tag: "Base · Stroke", testid: `svg-base-ai-${id}`, width: box.width, height: box.height,
      children: <><Thumb url={url} alt={`${row.source.name} (base)`} testid={`svg-base-ai-img-${id}`} onDims={() => {}} />
        <Corner id={id} side="base" /></> },
    bar: null,
  };
}

/** Everything the AI source side of a row is drawn from. */
interface AiSideArgs {
  row: SvgRow;
  id: string;
  box: { width: number; height: number };
  url: string | null;
  /** Reports the raster's own pixel size, which sets the box. */
  onDims: (d: Dims | null) => void;
  bar: ReactNode;
  /** Replaces the single image: the variant grid. */
  media?: ReactNode;
}

/** The AI source side: the main image, with the corner 🗑 of the accepted regeneration. */
function aiSide({ row, id, box, url, onDims, bar, media }: AiSideArgs): PreviewSide {
  return {
    slot: { tag: "AI source", testid: `svg-ai-${id}`, width: box.width, height: box.height,
      children: <>{media ?? <Thumb url={url} alt={row.source.name} testid={`svg-ai-img-${id}`} onDims={onDims} />}
        {url !== null && row.source.database !== true && <Corner id={id} side="ai" trash={aiCorner(row.meta, id)} />}</> }, // Paste and 🗑 change files of a folder
    bar,
  };
}

interface ThumbProps {
  url: string | null;
  alt: string;
  testid: string;
  onDims: (d: Dims) => void;
}

/** The AI source: it reports its own pixels so the pair can size its box. */
function Thumb({ url, alt, testid, onDims }: ThumbProps) {
  const onLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    const w = e.currentTarget.naturalWidth;
    const h = e.currentTarget.naturalHeight;
    if (w > 0 && h > 0) onDims({ w, h });
  }, [onDims]);
  return url === null
    ? <span className="svg-thumb missing" data-testid={testid}>Unreadable</span>
    : <img className="svg-thumb" src={url} alt={alt} loading="lazy" onLoad={onLoad} data-testid={testid} />;
}

/** What the AI-source strip shows and does for its row (wired from the panel's actions). */
interface AiBarActions {
  /** The row's AI image is being regenerated right now (svg/imgactions). */
  running: boolean;
  onMain: (id: string, version: number | null) => void;
}

/**
 * The AI-source strip under the pair (2026-10-19): the in-flight marker, the
 * version chips that pick the MAIN image (the I-54 switch) and the last
 * attempt's failure, read from the pair file — beside the image they are
 * about, INSIDE the pair cell (the row keeps exactly the cells its grid
 * declares; the "◍ Regenerate image" action lives in the decision cell).
 * Nothing to show = no strip.
 */
function AiSourceBar({ row, ai, chips }: { row: SvgRow; ai: AiBarActions; chips: boolean }) {
  const strip = stripOf(row, ai.running, chips);
  if (strip === null) return null;
  const id = row.source.id;
  return (
    <div className="svg-ai-bar" data-testid={`svg-ai-bar-${id}`}>
      {ai.running && (
        <span className="svg-progress-mini" data-testid={`svg-ai-running-${id}`} role="progressbar"
          aria-label="Regenerating the AI source image"><span /></span>
      )}
      {chips && <VersionChips row={row} onMain={ai.onMain} />}
      {strip.failure !== null && (
        <small className="svg-error" data-testid={`svg-ai-error-${id}`} title={strip.failure}>Last image attempt failed: {strip.failure}</small>
      )}
    </div>
  );
}

/** What the strip has to show — null when nothing is in flight, chosen or failed. */
function stripOf(row: SvgRow, running: boolean, withChips: boolean): { failure: string | null } | null {
  const versions = row.meta?.imageVersions ?? [];
  const failure = running ? null : lastImageFailure(versions);
  const chips = withChips && versions.some((v) => v.status === "done");
  return running || chips || failure !== null ? { failure } : null;
}

/** Original + every done regeneration, the main one marked; a click makes that version MAIN. */
function VersionChips({ row, onMain }: { row: SvgRow; onMain: AiBarActions["onMain"] }) {
  const versions = row.meta?.imageVersions.filter((v) => v.status === "done") ?? [];
  if (versions.length === 0) return null;
  const id = row.source.id;
  const main = mainVersionOf(row.meta);
  const chip = (key: string, text: string, version: number | null) => (
    <button key={key} type="button" className={`svg-btn tiny${main === version ? " primary" : ""}`}
      data-testid={`svg-ai-chip-${id}-${key}`} data-active={main === version ? "true" : "false"}
      title={main === version ? "Accept this version as the AI source" : "Accept and use this version as the AI source"}
      onClick={(e) => { e.stopPropagation(); onMain(id, version); }}>{text}</button>
  );
  return <>{chip("orig", "original", null)}{versions.map((v) => chip(String(v.version), `v${v.version}`, v.version))}</>;
}
