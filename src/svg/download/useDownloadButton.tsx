// useDownloadButton.tsx — the Download control the pinned bulk bar shows
// (2026-12-05), built once per selection so the memoised bar stays put.
import { useMemo, type ReactNode } from "react";
import type { DirHandleLike } from "../../lib/fs";
import type { SvgRow } from "../types";
import { svgDownloadItems } from "./downloadrows";
import SvgDownloadButton from "./SvgDownloadButton";

export function useDownloadButton(rows: readonly SvgRow[], checked: readonly string[], root: { current: DirHandleLike | null }, owner: object): ReactNode {
  return useMemo(
    () => <SvgDownloadButton count={checked.length} items={() => svgDownloadItems(rows, checked)} root={root} owner={owner} />,
    [rows, checked, root, owner],
  );
}
