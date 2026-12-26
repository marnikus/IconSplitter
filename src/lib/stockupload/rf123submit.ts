// rf123submit.ts — what the "123RF submit" run gets from the app (2026-12-26): the files that
// were uploaded to 123RF, so that the robot can check whether 123RF took all of them out of
// its FTP folder, and what its "Proceed" agrees to in the user's name. Pure.

import type { StockUploadBatch } from "./batchhistory";

/** One uploaded file, and when. */
export interface Rf123Sent { name: string; at: number }
export interface Rf123Want { sent: Rf123Sent[]; stopBeforeSubmit: boolean }

/** 123RF empties a full folder within 24 hours; what was sent two weeks ago is not in it any more. */
const RECENT_MS = 14 * 24 * 3_600_000;

/** Every file sent lately to these stocks (`ids`: 123RF and copies of it in Stocks). */
export function rf123SentOf(batches: readonly StockUploadBatch[], ids: ReadonlySet<string>, now: number): Rf123Sent[] {
  return batches.filter((b) => ids.has(b.stockId)).flatMap((b) => {
    const at = Date.parse(b.uploadedAt);
    return now - at <= RECENT_MS ? b.files.map((file) => ({ name: file.fileName, at })) : [];
  });
}

/** 123RF's own words beside "Proceed" of its upload queue (seen 2026-12-26). */
export const RF123_STATEMENTS: readonly string[] = [
  "Does not involve any sensitive subject matters such as child abuse or exploitation, invasion of privacy, pornography, lewd nudity and elements of discrimination against race, religion or faith.",
  "I have the right and/or own the rights to the media.",
  "Are absent of any trademarks and logos.",
  "Does not infringe the copyright or intellectual property rights of any party.",
  "I have proper and valid Model Releases for media with identifiable faces.",
  "I have proper and valid Property Releases for media that require a Property Release.",
];

/** The red line on its upload page for vectors (seen 2026-12-26). */
export const RF123_VECTOR_RULE = "To maintain quality standards, we accept only original, manually created vector artwork. AI-generated or auto-vectorized files are not permitted.";
