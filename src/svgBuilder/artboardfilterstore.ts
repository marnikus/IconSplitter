// artboardfilterstore.ts — the Final artboards filters survive a reload
// (2026-12-08), like every list tab's view (state/listviewstore.ts): read back
// through the filter's own parser (RULE 13).
import { parseArtboardFilter, type ArtboardFilter } from "../lib/svgBuilder/artboardfilter";
import { LIST_VIEW_KEYS, loadListView, saveListView } from "../state/listviewstore";

export const loadArtboardFilter = (): ArtboardFilter => loadListView(LIST_VIEW_KEYS.builderArtboards, parseArtboardFilter);

export function saveArtboardFilter(filter: ArtboardFilter): void {
  saveListView(LIST_VIEW_KEYS.builderArtboards, parseArtboardFilter(filter));
}
