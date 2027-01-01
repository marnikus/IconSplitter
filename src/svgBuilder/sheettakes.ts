// sheettakes.ts — a text or a file name given to a finished sheet on the Upload tab goes into the sheet itself (2027-01-01,
// docs/current/sor/library-saves-itself.md). Until then only its files had them; now that the files are made from the sheet by
// themselves, the sheet's older text would be saved over the newer one. The SVG builder need not have been opened.
import { putArtboards } from "../lib/library/client";
import { libraryArtboardOf } from "../lib/library/importplan";
import type { FinalArtboard } from "../lib/svgBuilder/artboards";
import { acceptSheetMetadata } from "../lib/svgBuilder/metadata";
import type { SheetMetadataFields } from "../lib/svgBuilder/types";
import { libraryMode } from "../state/librarymode";
import { loadBridgeConfig } from "../upload/configstore";
import { storeArtboards } from "./actions/artboards";
import { listsFrom } from "./actions/librarysource";
import { builderNow } from "./sheetfollower";

/** What is given; a name of null is the sheet's working name again. */
export interface SheetNews { metadata?: SheetMetadataFields; uploadName?: string | null }

function taken(a: FinalArtboard, { metadata, uploadName }: SheetNews): FinalArtboard {
  const next: FinalArtboard = { ...a, updated: new Date().toISOString(), ...(metadata === undefined ? {} : { metadata: acceptSheetMetadata(metadata) }) };
  if (typeof uploadName === "string") next.uploadName = uploadName;
  else if (uploadName === null) delete next.uploadName;
  return next;
}

/** One after the other: a name and then a text are two changes of one sheet. */
let last: Promise<unknown> = Promise.resolve();
/** Ids that are no sheets are left alone. Answers why it did not work, or null. */
export function sheetsTake(news: ReadonlyMap<string, SheetNews>): Promise<string | null> {
  if (news.size === 0 || libraryMode() !== "database") return Promise.resolve(null);
  const run = last.then(() => takeNow(news)).catch(() => "the database does not answer");
  last = run;
  return run;
}

async function takeNow(news: ReadonlyMap<string, SheetNews>): Promise<string | null> {
  const give = (list: readonly FinalArtboard[]) => list.map((a) => { const one = news.get(a.id); return one === undefined ? a : taken(a, one); });
  const builder = builderNow();
  if (builder !== null) {
    const artboards = give(builder.model.artboards), open = artboards.find((a) => a.id === builder.model.editingArtboardId);
    storeArtboards(builder, artboards);
    if (open !== undefined && news.get(open.id)?.metadata !== undefined) builder.dispatch({ metadata: open.metadata }); // else the stage would save its older text
    return null;
  }
  const base = loadBridgeConfig().url, lists = await listsFrom(base);
  if (typeof lists === "string") return lists;
  const sheets = give(lists.artboards.filter((a) => news.has(a.id)));
  if (sheets.length === 0) return null;
  const put = await putArtboards(sheets.map(libraryArtboardOf), [], base);
  return put.ok ? null : put.reason;
}
