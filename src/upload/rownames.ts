// rownames.ts — an icon that gets a text gets its file name with it (2027-01-01, docs/current/sor/upload-auto-name.md). Asked
// before the new text is remembered: what the app and the finished files have until then says whether the name was made from a
// text or typed by the user.
import type { IconMetadata } from "../lib/upload/meta";
import { stemOf } from "../lib/upload/export";
import { nameAfterText, type Words } from "../lib/upload/textname";
import { wasSent } from "../stockupload/sentitems";
import { cachedMeta } from "./metacache";
import type { UploadRow } from "./types";
import { getUploadName } from "./uploadnamestore";

export interface NameEntry { id: string; uploadName: string | null; workName: string }
type Row = Pick<UploadRow, "source" | "record" | "sourceHash" | "meta">;

function givenOf(row: Row, workName: string): string | null {
  const name = getUploadName(row.source.id) ?? row.record?.uploadName ?? null;
  return name === workName ? null : name;
}

/** What has to be stored so that the row carries its new text's name; nothing when it has the right one. */
export function namesFor(row: Row, text: IconMetadata): NameEntry[] {
  const id = row.source.id, workName = stemOf(row.source.svgName), given = givenOf(row, workName);
  const before = [cachedMeta(row.sourceHash)?.meta, row.record?.metadata, row.meta.metadata, row.source.words].filter((words): words is NonNullable<typeof words> => words != null) satisfies Words[];
  const name = nameAfterText({ given, before, text, sent: wasSent(id) }), uploadName = name === workName ? null : name;
  return uploadName === given ? [] : [{ id, uploadName, workName }];
}

/** Rows with an accepted text whose files would still go out under the working name. */
export const unnamed = (rows: readonly UploadRow[]): UploadRow[] =>
  rows.filter((row) => row.meta.state === "accepted" && !row.meta.edited && row.meta.metadata !== null && givenOf(row, stemOf(row.source.svgName)) === null);
