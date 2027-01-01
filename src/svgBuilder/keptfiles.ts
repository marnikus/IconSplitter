// keptfiles.ts — what a sheet's finished files keep when they are made again (2026-12-27, docs/current/sor/
// library-sheets-follow.md): the name and the accepted text the stocks know them by. A deep export folder could hold only the
// beginning of a long name (lib/upload/stemfit.ts), and a text accepted in the Upload tab is in the files alone: the sheet
// may still have a draft, which reaches neither its files nor their name before ✓ Accept. What the user changed in the sheet
// goes into the files, whoever makes them (2027-01-01, docs/current/sor/library-saves-itself.md): its name, its accepted text.
// Pure, but for the one question.
import { isRecord } from "../lib/isrecord";
import { packageRecords } from "../lib/library/filelinks";
import type { FinalArtboard } from "../lib/svgBuilder/artboards";
import type { SheetMetadata } from "../lib/svgBuilder/types";
import { parseExportRecord, type ExportRecord } from "../lib/upload/export";
import { madeFrom } from "../lib/upload/textname";

type TextBlock = ExportRecord["metadata"];
export interface KeptFiles {
  stem: string;
  metadata: SheetMetadata | null;
  /** The files' own text goes back into the record as it was: where it came from, when it was accepted. */
  block: TextBlock;
  /** What the sheet's key is made from (sheetstate.ts): another name or text than the sheet's own says "Changed". */
  key: { name: string; metadata: SheetMetadata | null };
}

/** No name of a sheet was ever cut below this many letters: a shorter longer name was typed by the user. */
const LONG_NAME = 100;
const isCutOf = (wanted: string, had: string): boolean => wanted.length > LONG_NAME && wanted.startsWith(`${had}_`);

function textOf(block: TextBlock): SheetMetadata | null {
  if (block === null || block.state !== "accepted" || block.title === "") return null;
  return { title: block.title, description: block.description, tags: [...block.tags], state: "accepted", validation: block.validation, fingerprint: block.fingerprint };
}

const ownText = (metadata: SheetMetadata | null): Pick<KeptFiles, "metadata" | "block"> & { shown: SheetMetadata | null } => ({ metadata, block: null, shown: metadata });

/** The files' accepted text, where the sheet has none; else the sheet's own. `shown`: the key's. */
function keptText(own: SheetMetadata | null, block: TextBlock): ReturnType<typeof ownText> {
  const theirs = textOf(block);
  return theirs === null || own?.state === "accepted" ? ownText(own) : { metadata: theirs, block, shown: own }; // a draft beside an accepted text is nothing to save
}

const nameOf = (had: ExportRecord | null): string | undefined => had?.uploadName ?? had?.workName;

/** `had`: the record of the files there are; null = none, or it cannot be read. */
export function keptFiles(artboard: FinalArtboard, wanted: string, had: ExportRecord | null): KeptFiles {
  const name = nameOf(had) ?? wanted, { metadata, block, shown } = keptText(artboard.metadata, had?.metadata ?? null);
  const ofDraft = block !== null && shown !== null && madeFrom(wanted, shown); // the sheet is named after a text its files do not have yet
  return { stem: ofDraft || isCutOf(wanted, name) ? name : wanted, metadata, block, key: { name: wanted, metadata: shown } };
}

/** The records of the finished files these sheets have. Throws when the database does not answer: their text would be lost. */
export async function recordsOf(ids: readonly string[], base: string): Promise<ReadonlyMap<string, ExportRecord>> {
  const got = await packageRecords(ids, base);
  if (!got.ok) throw new Error(got.reason);
  const records = isRecord(got.value.records) ? Object.entries(got.value.records) : [];
  return new Map(records.flatMap(([id, raw]) => { const record = parseExportRecord(raw); return record === null ? [] : [[id, record] as const]; }));
}
