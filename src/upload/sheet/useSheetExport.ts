// useSheetExport.ts — the export text of one icon of the grid (2026-12-26): the same as its row's preview
// (exportpreview.ts), but built in turns: hundreds of icons ask at once, and each takes some milliseconds of the page.
import { useEffect, useRef, useState } from "react";
import { createTurns } from "../../lib/turns";
import type { UploadSettings } from "../../lib/upload/settings";
import { inGroups } from "../../ui/sheet/SheetFrame";
import { useKept } from "../../ui/sheet/useKept";
import { buildPreview, knownPreview, previewKey } from "../exportpreview";

const inTurn = createTurns();

/** null until the first one is built; then the last one until the next is: never the bare icon. */
export function useSheetExport(source: string | null, settings: UploadSettings): string | null {
  const [built, setBuilt] = useState<{ key: string; svg: string | null } | null>(null);
  const latest = useRef(settings), named = useRef<{ source: string | null; settings: UploadSettings; key: string | null } | null>(null);
  latest.current = settings;
  // naming a text reads it whole: only when it, or the settings, changed
  if (named.current?.source !== source || named.current.settings !== settings) named.current = { source, settings, key: previewKey(source, settings) };
  const { key } = named.current;
  useEffect(() => {
    if (key === null || source === null || knownPreview(key) !== undefined) return undefined;
    return inTurn(() => { const { svg } = buildPreview(key, source, latest.current); inGroups(() => setBuilt({ key, svg })); });
  }, [key, source]);
  const now = key === null ? source : knownPreview(key)?.svg ?? (built?.key === key ? built.svg : null);
  return useKept(now);
}
