// UploadSheetCell.tsx — one icon of SVG to upload's grid (2026-12-26): the artboard it will be exported as, and a dot in
// the colour of its package's state.
import { memo, useMemo, useRef } from "react";
import type { DirHandleLike } from "../../lib/fs";
import { buildSvgPreview } from "../../lib/svgpreview";
import { rowSettings, type AppliedMap } from "../../lib/upload/decorations";
import type { SettingsOverrides, UploadSettings } from "../../lib/upload/settings";
import { useShadowArt } from "../../svg/SvgPreview";
import { useSvgText } from "../../svg/usesvgtext";
import SheetFrame, { inGroups, SheetDots, type CellPlace } from "../../ui/sheet/SheetFrame";
import { statusOf } from "../rowmodel";
import type { UploadRow } from "../types";
import { badgeClass } from "../UploadRowActions";
import { useSheetExport } from "./useSheetExport";

/** The badge's colours, strong enough for a dot on white. */
const DOTS: Record<string, string> = { processed: "#21b573", partial: "#f0b429", failed: "#ff4d6d", pending: "#8a93a6", generating: "#7c5cff" };

export interface UploadSheetCellProps extends CellPlace {
  row: UploadRow;
  defaults: UploadSettings;
  /** This row's own settings, and the decorations applied to it. */
  own: SettingsOverrides | undefined;
  applied: AppliedMap[string] | undefined;
  rootRef: { current: DirHandleLike | null };
  rootToken: number;
}

function useRowSettings({ row, defaults, own, applied }: UploadSheetCellProps): UploadSettings {
  const id = row.source.id;
  return useMemo(() => rowSettings(defaults, id, own === undefined ? {} : { [id]: own }, applied === undefined ? {} : { [id]: applied }), [defaults, id, own, applied]);
}

function UploadSheetCellView(p: UploadSheetCellProps) {
  const { row, defaults: _d, own: _o, applied: _a, rootRef, rootToken, ...place } = p;
  const art = useRef<HTMLSpanElement | null>(null), status = statusOf(row);
  const svg = useSheetExport(useSvgText(rootRef, rootToken, row.source.svgPath, inGroups), useRowSettings(p));
  const drawing = useMemo(() => (svg === null ? null : buildSvgPreview(svg)), [svg]);
  useShadowArt(drawing?.html ?? "", art, undefined);
  return (
    <SheetFrame ids="upload-sheet" id={row.source.id} {...place} art={art} busy={row.running !== null} label={`${row.source.svgName} · ${status}`}
      error={drawing === null || drawing.ok ? null : drawing.error ?? "This SVG cannot be shown."}>
      <SheetDots colors={[DOTS[badgeClass(status)]]} />
    </SheetFrame>
  );
}

export default memo(UploadSheetCellView);
