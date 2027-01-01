// textnames.ts — a sheet or a single artboard that gets a text gets its file name with it (2027-01-01,
// docs/current/sor/upload-auto-name.md; user: "as soon as the sheet or single artboard has metadata it should be renamed
// automatically to file name without … clicking"). The name is part of the sheet and moves with every edit of its text, so one
// made from the text before is known as such without being marked. Finished files take text and name by themselves
// (editedsheets.ts).
import type { FinalArtboard } from "../lib/svgBuilder/artboards";
import type { SheetMetadata } from "../lib/svgBuilder/types";
import { nameAfterText, type Words } from "../lib/upload/textname";
import { wasSent } from "../stockupload/sentitems";
import { getUploadName, setUploadNamesBatch } from "../upload/uploadnamestore";
import { artboardWorkName, resolvedArtboardUploadName } from "./actions/artboardrename";
import type { BuilderModel } from "./model";

type Lists = Pick<BuilderModel, "artboards" | "templates">;
/** The text some finished files were made with, by sheet. */
export type FilesTexts = ReadonlyMap<string, Words>;

const sameText = (a: SheetMetadata, b: SheetMetadata | null): boolean =>
  b !== null && JSON.stringify([a.state, a.title, a.description, a.tags]) === JSON.stringify([b.state, b.title, b.description, b.tags]);

/** The list with the names its new texts give. What the other tabs read is written once a text is accepted: not at every key. */
export function namedByText(model: Lists, next: readonly FinalArtboard[]): FinalArtboard[] {
  const before = new Map(model.artboards.map((a) => [a.id, a])), stored: Array<{ id: string; uploadName: string | null; workName: string }> = [];
  const artboards = next.map((a) => {
    const was = before.get(a.id), text = a.metadata;
    if (text === null || was === undefined || sameText(text, was.metadata)) return a;
    const workName = artboardWorkName(a, next, model.templates), given = resolvedArtboardUploadName(a, workName);
    const uploadName = nameAfterText({ given, before: was.metadata === null ? [] : [was.metadata], text, sent: wasSent(a.id) });
    if (text.state === "accepted" || uploadName === null) stored.push({ id: a.id, uploadName, workName });
    return uploadName === given ? a : { ...a, uploadName };
  });
  if (stored.length > 0) setUploadNamesBatch(stored);
  return artboards;
}

/** Sheets that came with an accepted text and no name (made outside the app, or by another window): named like the others; null = there are none. */
export function namedOnArrival(model: Lists): FinalArtboard[] | null {
  const unnamed = new Set(model.artboards.filter((a) => a.metadata?.state === "accepted" && !a.uploadName && getUploadName(a.id) === null).map((a) => a.id));
  if (unnamed.size === 0) return null;
  const textless = model.artboards.map((a) => (unnamed.has(a.id) ? { ...a, metadata: null } : a)); // as if the text came just now
  const named = namedByText({ ...model, artboards: textless }, model.artboards);
  return named.some((a, i) => a !== model.artboards[i]) ? named : null;
}

/** Sheets whose text was changed outside the app, their name not with it: the files know the text that name was made from; null = there are none. */
export function namedAfterFiles(model: Lists, had: FilesTexts): FinalArtboard[] | null {
  const before = model.artboards.map((a) => { const text = had.get(a.id); return text === undefined || a.metadata === null ? a : { ...a, metadata: { ...a.metadata, ...text } }; });
  const named = namedByText({ ...model, artboards: before }, model.artboards);
  return named.some((a, i) => a !== model.artboards[i]) ? named : null;
}
