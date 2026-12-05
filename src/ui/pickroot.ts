// pickroot.ts — the one way to point the app at a folder to scan (I-35).
// Every tab's picker goes through here, so the picked folder's real path is
// captured the same way everywhere: read the clipboard BEFORE the dialog (the
// click's activation is freshest there), pick, and read it once more when the
// first read named something else — a stale non-empty clipboard must never
// block the user's fresh copy (the third report, 2026-10-09). The captured
// text is matched against the folder that was really picked (exactly, or one
// level inside it) and never invented; the answer binds the picked HANDLE
// (I-63). When no text names it, the path is derived from a folder this app
// already placed exactly (I-51) — a real handle relationship in either
// direction, never text. Nothing else: a copied folder that is not this one is
// not completed into a guess (I-59).

import { pickDirectory } from "../batch/picker";
import { adoptCopiedText, readClipboardText, type ClipRead, type ClipState } from "../lib/clipboardpath";
import type { DirHandleLike } from "../lib/fs";
import { combineRoots, membersOf } from "../lib/combinedroot";
import { deriveRootPath, rememberKnownRoot, resolveRootPath } from "../lib/knownroots";
import "./bridgeroot";
import { NO_ROOT_PATH, type RootPathInfo } from "../lib/rootpath";
import { persistRootPath } from "../lib/rootstore";

/** The picked folder, plus the full path captured for it ("" when none). */
interface PickedRoot {
  handle: DirHandleLike;
  path: string;
  how: RootPathInfo["how"];
  /** What the clipboard did at pick time — it decides the line when nothing landed. */
  clip: ClipState;
  /** ＋ Add folder: the name of the folder added, and whether the root grew (false = it was in it already). */
  added?: string;
  grew?: boolean;
}

interface PickCapture extends RootPathInfo {
  clip: ClipState;
}

/**
 * Picks a folder and captures its real path from the clipboard. Returns null
 * when the user cancels (or the API is missing) — and stores nothing then.
 */
export async function pickRootWithPath(onPicked?: (handle: DirHandleLike) => void | Promise<void>): Promise<PickedRoot | null> {
  const ready = nextRoot; // the FOLDERS dropdown (2026-12-01): the tab's own open step takes this root — no dialog
  nextRoot = null;
  if (ready !== null) {
    await onPicked?.(ready);
    return { handle: ready, path: "", how: null, clip: "text", added: "", grew: true };
  }
  const base = addTo; // "＋ Add folder" (2026-11-30): this pick joins the tab's folder instead of replacing it
  addTo = null;
  const before = await readClipboardText();
  const handle = await pickDirectory();
  if (!handle) return null;
  const root = base === null ? handle : await combineRoots(base, handle);
  // kept the moment the dialog closes (2026-11-26): the capture below may wait on a
  // clipboard permission prompt, and a reload during that wait lost the user's pick
  const taken = onPicked?.(root);
  const capture = await pathForPick(handle, before); // the path belongs to the folder just picked
  await taken;
  return { handle: root, path: capture.path, how: capture.how, clip: capture.clip, ...(base === null ? {} : { added: handle.name, grew: root !== base }) };
}

/**
 * A folder to SAVE into (Generate SVG Download, 2026-12-05): the picker and the
 * same path capture as a scan root — but never the tab's queued root or its
 * ＋ Add folder, which belong to the next scan pick. Null when cancelled.
 */
export async function pickTargetFolder(): Promise<{ handle: DirHandleLike; path: string } | null> {
  const before = await readClipboardText();
  const handle = await pickDirectory();
  if (!handle) return null;
  return { handle, path: (await pathForPick(handle, before)).path };
}

/** The folder the NEXT pick is added to (set by the ＋ Add folder button right before it opens the tab's own picker). */
let addTo: DirHandleLike | null = null;
export function addNextPickTo(root: DirHandleLike | null): void { addTo = root; }

/** The root the NEXT pick answers with instead of opening the dialog (a folder checked, unchecked or removed in the list). */
let nextRoot: DirHandleLike | null = null;
export function queueRootForNextPick(root: DirHandleLike | null): void { nextRoot = root; }

/**
 * The path of the picked folder: the before-dialog copy when it names the
 * folder, else the after-dialog copy, else the derivation from a known
 * relative folder (exact both ways, I-51), else nothing at all and an honest
 * empty binding — a name-same's remembered path must never stand in for this
 * folder (I-63).
 */
async function pathForPick(handle: DirHandleLike, before: ClipRead): Promise<PickCapture> {
  const fromBefore = await adoptCopiedText(handle, before.text);
  if (fromBefore.path !== "") return { ...fromBefore, clip: before.state };
  const after = await readClipboardText();
  const fromAfter = await adoptCopiedText(handle, after.text);
  if (fromAfter.path !== "") return { ...fromAfter, clip: after.state };
  return { ...(await derivedOrNothing(handle)), clip: after.state };
}

/** The handle-derived answer, saved and bound — or an honest empty binding. */
async function derivedOrNothing(handle: DirHandleLike): Promise<RootPathInfo> {
  const derived = await deriveRootPath(handle);
  if (derived === null) {
    rememberKnownRoot(handle, "");
    void resolveRootPath(handle); // the local helper finds it in the background (2026-11-16); the rows update when bound
    return NO_ROOT_PATH;
  }
  const info: RootPathInfo = { path: derived, how: "derived" };
  rememberKnownRoot(handle, info.path, "derived");
  await persistRootPath(handle, info);
  return info;
}

/**
 * The whole pick step every caller needs: pick, hand the handle to `take` (which
 * stores what its feature keeps) AT ONCE, adopt the copied path, and return the handle
 * plus the one line to say about the capture — null when the user cancelled.
 * `take` runs before the caller scans, so the feature's own state is set first.
 */
export async function pickFolderFor(
  take: (handle: DirHandleLike) => void | Promise<void>,
): Promise<{ handle: DirHandleLike; message: string | null } | null> {
  const picked = await pickRootWithPath(take); // `take` stores the folder before the path capture
  if (!picked) return null;
  return { handle: picked.handle, message: pickMessage(picked) };
}

/**
 * The one line every caller says about a capture — or null to stay quiet. The
 * path itself is on screen in the folder row (I-46), so the toast only has to
 * say that the capture happened.
 */
export function pickMessage(picked: PickedRoot): string | null {
  if (picked.added === "") {
    const n = membersOf(picked.handle).length;
    return n === 1 ? `Reading “${picked.handle.name}”` : `Reading ${n} folders as one list`;
  }
  if (picked.added !== undefined) {
    const n = membersOf(picked.handle).length;
    return picked.grew ? `“${picked.added}” added — ${n} folders are combined into one list` : `“${picked.added}” is already one of the combined folders`;
  }
  return picked.path !== "" ? `Folder path captured: ${picked.path}` : captureHelp(picked.clip);
}

/**
 * What to say when the path could not be captured — the row names the folder,
 * and this tells the user the one action that still fills it in (I-52/RULE 12).
 * A blocked read needs the paste (no permission needed); anything else is the
 * normal Explorer copy plus the Rescan that re-reads it.
 */
function captureHelp(clip: ClipState): string {
  if (clip === "blocked" || clip === "unsupported") {
    return "Folder path not captured — the browser blocked the clipboard: copy it in Explorer, then press Ctrl+V here";
  }
  return "Finding the folder's full path through the local helper… (if it is not running, start it, then Rescan)";
}
