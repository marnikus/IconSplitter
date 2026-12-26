// disksave.ts — which files the helper replaces for the page, and which stay the browser's (2026-12-26,
// docs/current/sor/folder-saving.md). The helper replaces only what is there; a new file, one it cannot take and a folder it
// does not know are answered back, and the caller writes those with the browser as before. Nothing throws.
import { membersOf } from "./combinedroot";
import type { DiskSave } from "./diskclient";
import { forgetHelperKey, helperKey, type ViewIo } from "./diskview";
import type { DirHandleLike } from "./fs";

/** One request: the helper takes 8 MB at once. */
const PER_REQUEST = { files: 250, chars: 2_000_000 };

function requestsOf(files: readonly DiskSave[]): DiskSave[][] {
  const out: DiskSave[][] = [];
  let chars = 0;
  for (const f of files) {
    const last = out.at(-1);
    if (last === undefined || last.length === PER_REQUEST.files || chars + f.text.length > PER_REQUEST.chars) { out.push([f]); chars = f.text.length; } else { last.push(f); chars += f.text.length; }
  }
  return out;
}

/** `missing`: this folder has no such file. `mine`: the browser's, whatever other folder there is. `silent`: the helper did not answer. */
interface Outcome { missing: DiskSave[]; mine: DiskSave[]; silent: boolean }

/** One request; a helper that was started anew has forgotten the folder and is shown it once more. */
async function ask(folder: DirHandleLike, files: readonly DiskSave[], io: ViewIo, show: boolean) {
  for (const again of [false, true]) {
    const key = await helperKey(folder, io, show || again);
    if (key === null) return null;
    const got = await io.client.replace(key, files);
    if (got !== null) return got;
    forgetHelperKey(folder);
  }
  return null;
}

async function replaceIn(folder: DirHandleLike, files: readonly DiskSave[], io: ViewIo, show: boolean): Promise<Outcome> {
  const out: Outcome = { missing: [], mine: [], silent: false };
  for (const request of requestsOf(files)) {
    const got = out.silent ? null : await ask(folder, request, io, show);
    if (got === null) { out.silent = true; out.mine.push(...request); continue; }
    request.forEach((f, i) => { if (got[i] === "none") out.missing.push(f); else if (got[i] !== "saved") out.mine.push(f); });
  }
  return out;
}

/**
 * Replaces these files through the helper; answers the ones it did not. Of several folders opened as one, a file is where
 * the first of them has it (lib/combinedroot): when one does not answer, the next is not asked — the file could be there.
 * `show`: a folder the helper does not know yet is shown to it (worth it for many files, not for one).
 */
export async function replaceFiles(root: DirHandleLike, files: readonly DiskSave[], io: ViewIo, show: boolean): Promise<DiskSave[]> {
  const mine: DiskSave[] = [];
  let left: DiskSave[] = [...files];
  for (const folder of membersOf(root)) {
    if (left.length === 0) break;
    const got = await replaceIn(folder, left, io, show);
    mine.push(...got.mine);
    left = got.missing;
    if (got.silent) break;
  }
  return [...mine, ...left];
}
