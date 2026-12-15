// usefoldermembership.ts — the Generate SVG list's "which added folder" map
// (2026-12-03, lib/foldermembers): worked out after each scan, only for a
// combined root, and only again when the root or the set of listed paths
// changes — a run that only changes statuses costs nothing. Until it lands the
// Folder filter shows every row (inFolders), so the list never flashes empty.

import { useEffect, useMemo, useState } from "react";
import { isCombinedRoot } from "../lib/combinedroot";
import { folderMembership } from "../lib/foldermembers";
import type { DirHandleLike } from "../lib/fs";
import type { SvgRow } from "./types";
import { beginFileLoad, withFileLoad } from "../lib/fileload";

export function useFolderMembership(rootRef: { current: DirHandleLike | null }, rootToken: number, rows: readonly SvgRow[]): ReadonlyMap<string, number> | undefined {
  const paths = useMemo(() => [...new Set(rows.map((r) => r.source.relPath).filter((p) => p !== ""))].sort().join("\n"), [rows]);
  const [map, setMap] = useState<ReadonlyMap<string, number> | undefined>(undefined);
  useEffect(() => {
    const root = rootRef.current;
    if (root === null || !isCombinedRoot(root) || paths === "") { setMap(undefined); return undefined; }
    let live = true;
    // one lookup per folder and member, after every scan: said at the top while it takes long (RULE 28)
    withFileLoad(beginFileLoad("svg", "Checking which folder holds each icon", { delayMs: 250 }), () => folderMembership(root, paths.split("\n"))).then((m) => { if (live) setMap(m); }).catch(() => { if (live) setMap(undefined); });
    return () => { live = false; };
  }, [rootRef, rootToken, paths]);
  return map;
}
