// keptfiles.ts — what a sheet's finished files keep when they are made again (2026-12-27, docs/current/sor/
// library-sheets-follow.md): the name and the accepted text the stocks know them by. A deep export folder could hold only the
// beginning of a long name (lib/upload/stemfit.ts), and a text accepted in the Upload tab is in the files alone: the sheet
// may still have a draft. After an icon's change (`itself`) only the drawings are new; 🗄 Save to DB takes the sheet's own
// new name and accepted text. Pure, but for the one question.
import { isRecord } from "../lib/isrecord";
import { packageRecords } from "../lib/library/filelinks";
import type { FinalArtboard } from "../lib/svgBuilder/artboards";
import type { SheetMetadata } from "../lib/svgBuilder/types";
import { parseExportRecord, type ExportRecord } from "../lib/upload/export";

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
const sameText = (a: SheetMetadata, b: SheetMetadata): boolean => JSON.stringify([a.title, a.description, a.tags]) === JSON.stringify([b.title, b.description, b.tags]);

const ownText = (metadata: SheetMetadata | null): Pick<KeptFiles, "metadata" | "block"> & { shown: SheetMetadata | null } => ({ metadata, block: null, shown: metadata });

/** The files' accepted text, where the sheet has none, or after an icon's change; else the sheet's own. `shown`: the key's. */
function keptText(own: SheetMetadata | null, block: TextBlock, itself: boolean): ReturnType<typeof ownText> {
  const theirs = textOf(block);
  if (theirs === null) return ownText(own);
  if (own === null || own.state !== "accepted") return { metadata: theirs, block, shown: own }; // a draft beside an accepted text is nothing to save
  return itself && !sameText(own, theirs) ? { metadata: theirs, block, shown: theirs } : ownText(own);
}

/** `had`: the record of the files there are; null = none, or it cannot be read. */
export function keptFiles(artboard: FinalArtboard, wanted: string, had: ExportRecord | null, itself: boolean): KeptFiles {
  const name = had?.uploadName ?? had?.workName ?? wanted, cut = isCutOf(wanted, name), stem = itself || cut ? name : wanted;
  const { metadata, block, shown } = keptText(artboard.metadata, had?.metadata ?? null, itself);
  return { stem, metadata, block, key: { name: cut ? wanted : stem, metadata: shown } };
}

/** The records of the finished files these sheets have. Throws when the database does not answer: their text would be lost. */
export async function recordsOf(ids: readonly string[], base: string): Promise<ReadonlyMap<string, ExportRecord>> {
  const got = await packageRecords(ids, base);
  if (!got.ok) throw new Error(got.reason);
  const records = isRecord(got.value.records) ? Object.entries(got.value.records) : [];
  return new Map(records.flatMap(([id, raw]) => { const record = parseExportRecord(raw); return record === null ? [] : [[id, record] as const]; }));
}
