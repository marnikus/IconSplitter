// textname.ts — the file name an item carries after it got a text (2027-01-01, docs/current/sor/upload-auto-name.md; user:
// "as soon as the sheet or single artboard has metadata it should be renamed automatically to file name without … clicking").
// The name is the one ✎ Rename for upload makes from Title + Description. Two names stay: one the user typed, and one a stock
// already has — its page and the submit robots know the files by it. Pure.
import { buildUploadName } from "./uploadname";

export interface Words { title: string; description: string }

/** A folder could hold only the beginning of a long name (stemfit.ts); a shorter beginning was typed by the user. */
const CUT_FROM = 60;

export function madeFrom(name: string, words: Words): boolean {
  const whole = buildUploadName(words);
  return whole !== "" && (name === whole || (name.length >= CUT_FROM && whole.startsWith(`${name}_`)));
}

/** `given`: the name it has beside its working name; `before`: every text it is known to have had. null = the working name. */
export function nameAfterText({ given, before, text, sent }: { given: string | null; before: readonly Words[]; text: Words; sent: boolean }): string | null {
  if (given !== null && (sent || madeFrom(given, text) || !before.some((words) => madeFrom(given, words)))) return given;
  return buildUploadName(text) || null;
}
