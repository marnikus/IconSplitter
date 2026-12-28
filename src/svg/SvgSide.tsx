// SvgSide.tsx — the SVG side of a row's previews: the version the row shows, and
// the other versions to pick from. With two or more usable versions the side is a
// set of TILES (2026-12-24, user: "select versions for SVG same as it works for
// AI sources"): the shown one stays the live preview in the big tile — double-click
// or ✎ Edit opens the edit mode, Ctrl + hover and Ctrl + scroll work — and every
// other version is a small drawn tile, one click away. The Variants list's Chips
// view, and a single version, keep the one framed preview with chips under it
// (2026-10-19). Either way a click is the Versions dialog's "Use this version" in
// one step: same owner (preferVersion), same toast, same pair-file write, and just
// like it a CHOICE — the row stays as approved or unapproved as it was.

import { useCallback, useMemo, useRef, type ReactNode } from "react";
import type { DirHandleLike } from "../lib/fs";
import { previewFrame, type PreviewBackground, type PreviewFrame } from "../lib/svgbackground";
import { buildSvgPreview, type SvgPreview } from "../lib/svgpreview";
import { zoomBoxRatio } from "../lib/zoom";
import type { PreviewSlot } from "../ui/PairedThumbs";
import { useVariantView } from "../ui/variantview";
import { openSvgEditor } from "./pathedit/editmodalstore";
import { Corner, svgCorner } from "./previewtrash";
import { previewTargetOf, shownVersion } from "./rowmodel";
import { SVG_STROKE_SHEET } from "./strokesheet";
import { editBlocked, svgBarOf } from "./svgeditslot";
import SvgPreviewBox, { useShadowArt } from "./SvgPreview";
import { useCutSettings } from "./tailcut/cutsettings";
import type { TailMarks } from "./tailcut/tailmarks";
import { useRowTailMarks } from "./tailcut/tailreview";
import type { SvgRow } from "./types";
import { useSvgText } from "./usesvgtext";
import VariantTiles, { type Variant, type VariantPlace } from "./VariantTiles";

export interface SvgSideArgs {
  rootRef: { current: DirHandleLike | null };
  rootToken: number;
  row: SvgRow;
  thumb: number;
  bg: PreviewBackground;
  /** Shows a recorded SVG version (the dialog's preferVersion); absent = nothing to pick with. */
  onPreferSvg?: (id: string, version: number) => void;
}

/** The SVG side's preview slot and the bar cell under it. */
export function useSvgSide(a: SvgSideArgs): { slot: PreviewSlot; bar: ReactNode } {
  const { row, onPreferSvg } = a;
  const { live, target, review } = useLiveSvg(a);
  const { svg, art, id } = live;
  const frame = useMemo(() => previewFrame(a.bg), [a.bg]);
  const versions = useMemo(() => usableVersions(row), [row]);
  const grid = useVariantView() === "grid" && onPreferSvg !== undefined && versions.length > 1;
  const bar = useMemo(
    () => svgBarOf(row, svg, onPreferSvg === undefined || grid ? null : <SvgVersionChips row={row} onPrefer={onPreferSvg} />, review),
    [row, svg, onPreferSvg, grid, review],
  );
  // zoomBoxRatio: the vector's own viewBox ratio at the zoom height, a square until the document parses
  const box = zoomBoxRatio(a.thumb, art !== null && art.ok ? art.ratio : 1);
  const trash = row.source.database === true ? null : <Corner id={id} side="svg" trash={svgCorner(target, id)} />; // Paste and 🗑 change files of a folder
  const slot = grid
    ? tilesSlot(<SvgVersionTiles side={a} live={live} frame={frame} versions={versions} box={box} />, { live, box, frame, trash })
    : framedSlot({ live, box, frame, trash });
  return { slot, bar };
}

/** The version the row shows: its document, its picture, and whether it can be edited now. */
function useLiveSvg({ rootRef, rootToken, row }: SvgSideArgs) {
  const id = row.source.id;
  const target = useMemo(() => previewTargetOf(row), [row]);
  const path = target?.svgPath ?? "";
  const svg = useSvgText(rootRef, rootToken, path);
  const art = useMemo(() => (svg === null ? null : buildSvgPreview(svg)), [svg]);
  const { review, marks } = useRowTailMarks(id, path, svg, useCutSettings());
  const canEdit = useMemo(() => editBlocked(row, svg) === null, [row, svg]);
  const live: LiveArgs = { svg, art, id, stem: row.source.stem, version: target?.version ?? 0, marks, canEdit };
  return { live, target, review };
}

/** The versions that can be shown: generated and valid. */
function usableVersions(row: SvgRow): Variant[] {
  return (row.meta?.versions ?? []).filter((v) => v.status === "generated" && v.validation.ok)
    .map((v) => ({ key: String(v.version), label: `v${v.version}`, path: v.svgPath, version: v.version }));
}

/** Everything the shown version is drawn from — nothing else is read. */
interface LiveArgs {
  svg: string | null;
  art: SvgPreview | null;
  id: string;
  stem: string;
  version: number;
  /** Tail-cutter highlights while a review is open (preview only). */
  marks?: TailMarks;
  /** False while this row cannot be edited: a double-click then does nothing. */
  canEdit: boolean;
}

/** The shown version, live: double-click opens the edit mode on it. */
function LivePreview({ live, box }: { live: LiveArgs; box: { width: number; height: number } }) {
  const { svg, art, id, stem, version, marks, canEdit } = live;
  const open = (e: React.MouseEvent) => {
    if (!canEdit) return;
    e.stopPropagation();
    // the tiles' arrow keys must not follow the user into the editor
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    openSvgEditor(id);
  };
  return (
    <div className="svg-open-edit" style={{ display: "contents" }} title={canEdit ? "Double-click to edit" : undefined} onDoubleClick={open}>
      <SvgPreviewBox code={svg} preview={art ?? undefined} box={box} testid={`svg-prev-${id}`} marks={marks}
        label={`${stem} SVG v${version}`} version={version} strokeSheet={SVG_STROKE_SHEET} />
    </div>
  );
}

interface SlotArgs { live: LiveArgs; box: { width: number; height: number }; frame: PreviewFrame; trash: ReactNode }

/** One version: the framed document, in the box its own ratio asks for. */
function framedSlot({ live, box, frame, trash }: SlotArgs): PreviewSlot {
  return {
    ...slotOf(live, box, frame),
    className: `svg-preview-frame${frame.outline ? " contrast" : ""}`,
    background: frame.color,
    children: <><LivePreview live={live} box={box} />{trash}</>,
  };
}

/** Several versions: the tiles carry the frame's colour, the space between them is the page's. */
function tilesSlot(tiles: ReactNode, { live, box, frame, trash }: SlotArgs): PreviewSlot {
  return { ...slotOf(live, box, frame), children: <>{tiles}{trash}</> };
}

function slotOf(live: LiveArgs, box: SlotArgs["box"], frame: PreviewFrame): Omit<PreviewSlot, "children"> {
  return {
    tag: live.version > 0 ? `SVG v${live.version}` : "SVG", testid: `svg-prev-frame-${live.id}`,
    width: box.width, height: box.height, attrs: { "data-bg": frame.color },
  };
}

/** A tile's edge and padding around the live preview, both sides together (.variant-tile.active). */
const TILE_EDGE = 8;

const titleOf = (v: Variant, active: boolean) =>
  (active ? `${v.label} is the version the row shows and exports` : `Show ${v.label} — choosing does not approve the row`);

interface TilesArgs { side: SvgSideArgs; live: LiveArgs; frame: PreviewFrame; versions: Variant[]; box: { width: number; height: number } }

function SvgVersionTiles({ side, live, frame, versions, box }: TilesArgs) {
  const { rootRef, rootToken, row, onPreferSvg } = side;
  const chosen = row.meta?.preferred ?? null;
  const art = useCallback((v: Variant, place: VariantPlace) =>
    <VersionArt rootRef={rootRef} rootToken={rootToken} path={v.path} label={place === "popover" ? `${v.label} — large preview` : v.label} />, [rootRef, rootToken]);
  // the stored choice, not the shown default: that one can still be pinned by its label
  const pick = useCallback((version: number | null) => {
    if (version !== null && version !== chosen) onPreferSvg?.(row.source.id, version);
  }, [chosen, onPreferSvg, row.source.id]);
  return (
    <VariantTiles id={row.source.id} ids="svg-ver" what="SVG versions" variants={versions} selected={String(live.version)} box={box}
      onPick={pick} titleOf={titleOf} art={art} background={frame.color} outline={frame.outline}
      face={(size) => <LivePreview live={live} box={{ width: size - TILE_EDGE, height: size - TILE_EDGE }} />} />
  );
}

/** One version drawn in a tile or the popover: the same sanitized document and preview stroke as the big one. */
function VersionArt({ rootRef, rootToken, path, label }: { rootRef: SvgSideArgs["rootRef"]; rootToken: number; path: string; label: string }) {
  const code = useSvgText(rootRef, rootToken, path);
  const art = useMemo(() => (code === null ? null : buildSvgPreview(code)), [code]);
  const host = useRef<HTMLSpanElement | null>(null);
  useShadowArt(art?.html ?? "", host, SVG_STROKE_SHEET);
  return <>
    <span ref={host} className="variant-art" role="img" aria-label={label} />
    {art !== null && !art.ok && <span className="variant-art-failed" title={art.error ?? undefined}>Preview failed</span>}
  </>;
}

/** The SVG version chips under the single preview (2026-10-19): one per usable version, the shown one marked. */
function SvgVersionChips({ row, onPrefer }: { row: SvgRow; onPrefer: (id: string, version: number) => void }) {
  const usable = usableVersions(row);
  if (usable.length < 1) return null; // the 🗑 lives on the preview corner, not here (2026-11-17)
  const id = row.source.id;
  const shown = shownVersion(row)?.version ?? null;
  return (
    <div className="svg-ai-bar" data-testid={`svg-ver-bar-${id}`}>
      {usable.map(({ key, label, version }) => {
        const on = version === shown;
        // The stored choice, not the approval: choosing never approves the row.
        const chosen = row.meta?.preferred === version;
        return (
          <button key={key} type="button" className={`svg-btn tiny${on ? " primary" : ""}`}
            data-testid={`svg-ver-chip-${id}-${key}`} data-active={on ? "true" : "false"} aria-pressed={on}
            title={chosen ? "This SVG version is the one the row shows and exports" : "Show this SVG version — choosing does not approve the row"}
            onClick={(e) => { e.stopPropagation(); if (!chosen && version !== null) onPrefer(id, version); }}>{label}</button>
        );
      })}
    </div>
  );
}
