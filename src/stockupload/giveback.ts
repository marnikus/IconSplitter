// giveback.ts — a text or a file name given on the Upload tab goes back to what the files are made from (2027-01-01,
// docs/current/sor/library-saves-itself.md): into the sheet of a sheet's files, into the row of SVG to upload of an icon's.
// Finished files are made again by themselves since then, and would get the older ones back. 🗄 Database only.
import { isSheetItem } from "../lib/stockupload/itemstyle";
import type { ExportedItem } from "../lib/stockupload/types";
import type { IconMetadata } from "../lib/upload/meta";
import { libraryMode } from "../state/librarymode";
import { sheetsTake } from "../svgBuilder/sheettakes";
import { rowTakesText } from "../upload/editedicons";
import { rememberMeta } from "../upload/metacache";
import { getUploadName } from "../upload/uploadnamestore";

type Say = (msg: string, err?: boolean) => void;
const notKept = (say: Say) => (why: string | null): void => { if (why !== null) say(`The artboard itself was not changed — ${why}. Change it in the SVG builder too`, true); };

/** An icon's name is one for all tabs already (upload/uploadnamestore.ts); a sheet carries its own. */
export async function namesGiven(items: readonly ExportedItem[], names: readonly { id: string; uploadName: string | null }[], say: Say): Promise<void> {
  const sheets = new Set(items.filter(isSheetItem).map((i) => i.id));
  notKept(say)(await sheetsTake(new Map(names.filter((n) => sheets.has(n.id)).map((n) => [n.id, { uploadName: n.uploadName }]))));
}

/** Called when the files have the text, and the name made of it. */
export async function textGiven(item: ExportedItem, text: IconMetadata, say: Say): Promise<void> {
  if (libraryMode() !== "database") return;
  const uploadName = getUploadName(item.id);
  if (isSheetItem(item)) return notKept(say)(await sheetsTake(new Map([[item.id, { metadata: text, ...(uploadName === null ? {} : { uploadName }) }]])));
  rememberMeta(item.record.source?.fingerprint ?? "", { state: "accepted", meta: text });
  rowTakesText(item.id, text);
}
