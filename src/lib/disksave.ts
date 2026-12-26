// disksave.ts — which files the helper replaces for the page, and which stay the browser's (2026-12-26,
// docs/current/sor/folder-saving.md). A file it cannot take, a folder it does not know and a new file that could belong to two
// folders are answered back, and the caller writes those with the browser as before. Nothing throws.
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

/** `missing`: not in this folder (`near`: but the folder it belongs in is). `mine`: the browser's, whatever other folder there is. `silent`: the helper did not answer. */
interface Outcome { missing: DiskSave[]; near: DiskSave[]; mine: DiskSave[]; silent: boolean }
/** `show`: a folder the helper does not know yet is shown to it. `make`: a file that is not there yet is made. */
interface How { show: boolean; make: boolean }

/** One request; a helper that was started anew has forgotten the folder and is shown it once more. */
async function ask(folder: DirHandleLike, files: readonly DiskSave[], io: ViewIo, how: How) {
  for (const again of [false, true]) {
    const key = await helperKey(folder, io, how.show || again);
    if (key === null) return null;
    const got = await io.client.replace(key, files, how.make);
    if (got !== null) return got;
    forgetHelperKey(folder);
  }
  return null;
}

async function replaceIn(folder: DirHandleLike, files: readonly DiskSave[], io: ViewIo, how: How): Promise<Outcome> {
  const out: Outcome = { missing: [], near: [], mine: [], silent: false };
  for (const request of requestsOf(files)) {
    const got = out.silent ? null : await ask(folder, request, io, how);
    if (got === null) { out.silent = true; out.mine.push(...request); continue; }
    request.forEach((f, i) => {
      if (got[i] === "saved") return;
      if (got[i] === "none") out.near.push(f);
      (got[i] === "none" || got[i] === "nowhere" ? out.missing : out.mine).push(f);
    });
  }
  return out;
}

/**
 * Replaces these files through the helper; answers the ones it did not. Of several folders opened as one, a file is where
 * the first of them has it (lib/combinedroot): when one does not answer, the next is not asked — the file could be there. A
 * new file goes where its folder is; when two have that folder, the browser looks which files it belongs to.
 * `show`: a folder the helper does not know yet is shown to it (worth it for many files, not for one).
 */
export async function replaceFiles(root: DirHandleLike, files: readonly DiskSave[], io: ViewIo, show: boolean): Promise<DiskSave[]> {
  const members = membersOf(root), alone = members.length === 1, mine: DiskSave[] = [], near = new Map<DiskSave, DirHandleLike[]>();
  let left: DiskSave[] = [...files];
  for (const folder of members) {
    if (left.length === 0) break;
    const got = await replaceIn(folder, left, io, { show, make: alone });
    mine.push(...got.mine);
    left = got.missing;
    if (got.silent) return [...mine, ...left];
    for (const f of got.near) near.set(f, [...(near.get(f) ?? []), folder]);
  }
  for (const folder of alone ? [] : members) {
    const here = new Set(left.filter((f) => near.get(f)?.length === 1 && near.get(f)![0] === folder));
    if (here.size === 0) continue;
    const got = await replaceIn(folder, [...here], io, { show, make: true }), lost = new Set([...got.mine, ...got.missing]);
    left = left.filter((f) => !here.has(f) || lost.has(f));
  }
  return [...mine, ...left];
}
