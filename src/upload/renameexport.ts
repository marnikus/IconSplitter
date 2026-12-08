// renameexport.ts — atomic rename of exported files inside an `export/` folder
// (both `SVG to upload` pair packages and `SVG builder` `_artboard_sheets`
// exports). Keeps `workName` + `pair.id` unchanged while renaming exported
// artifacts (`svg`, `jpeg`, `jpg`, `eps`, `zip`, `png`) to `<uploadName>.<ext>`
// and updating `export.json` (`workName`, `uploadName`, and `outputs.*.path`).
//
// Speed (2026-12-08, user: 998 icons took minutes): a file is RENAMED IN PLACE by
// the browser (`handle.move(newName)`) — its bytes never pass through the page.
// It used to be read, written to `_rename_stage.<ext>`, read back, written again
// under the new name, read back and the old one removed: a 15 MP JPEG crossed
// the page five times. A browser without `move` copies each file ONCE, verified
// (the browser's own write is already atomic — it writes a temporary twin and
// swaps it in). The folder is listed once instead of probing each name, and
// export.json is one verified write, still LAST (RULE 23). A rename interrupted
// after the files moved is finished by running it again: files found under the
// new name are taken as they are.
// The name is first fitted to what the folder can hold (lib/upload/stemfit.ts).

import { listChildNames, probePath, readBytesAt, readTextAt, tryGetFile, writeFileOverwrite, type DirHandleLike } from "../lib/fs";
import { isRecord } from "../lib/isrecord";
import { sameBytes } from "./exportcommit";
import {
  parseExportRecord,
  serializeExportRecord,
  stemOf,
  type ExportRecord,
} from "../lib/upload/export";
import { sha256Hex } from "../lib/upload/hash";
import { stripEpsIdentity } from "../lib/upload/epsclean";
import { fitStemToDir } from "../lib/upload/stemfit";
import { effectiveExportStem } from "../lib/upload/uploadname";

export interface RenameExportArgs {
  root: DirHandleLike;
  exportDir: string;
  workName: string;
  nextUploadName: string | null;
  now?: string;
}

export type RenameExportResult =
  | { ok: true; diskRenamed: boolean; alreadyNamed?: boolean; uploadName: string; record: ExportRecord | null }
  | { ok: false; reason: string };

const OUTPUT_KEYS = ["svg", "jpg", "png", "eps", "zip"] as const;
const utf8 = (s: string) => new TextEncoder().encode(s);
const unutf8 = (b: Uint8Array) => new TextDecoder().decode(b);

async function writeVerifiedBytes(dir: DirHandleLike, name: string, expected: Uint8Array): Promise<void> {
  await writeFileOverwrite(dir, name, new Blob([expected as BlobPart]));
  const back = await readBytesAt(dir, name);
  if (back === null || !sameBytes(back, expected)) throw new Error(`verify failed for ${name}`);
}

function fileNameOf(relPath: string): string {
  const norm = relPath.replace(/\\/g, "/");
  const idx = norm.lastIndexOf("/");
  return idx >= 0 ? norm.slice(idx + 1) : norm;
}

function extOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function replaceLeaf(relPath: string, newName: string): string {
  const slash = relPath.replace(/\\/g, "/").lastIndexOf("/");
  return slash >= 0 ? `${relPath.slice(0, slash)}/${newName}` : newName;
}

/**
 * `from` renamed to `to` in place by the browser — no bytes read or written. False when this browser (or this
 * handle) cannot: the caller copies instead.
 */
async function renamedInPlace(dir: DirHandleLike, from: string, to: string): Promise<boolean> {
  const handle = await tryGetFile(dir, from);
  const move = (handle as { move?: (name: string) => Promise<void> } | null)?.move;
  if (handle === null || typeof move !== "function") return false;
  try { await move.call(handle, to); return true; } catch { return false; }
}

async function commitJson(dir: DirHandleLike, record: ExportRecord): Promise<void> {
  const bytes = utf8(serializeExportRecord(record));
  if (parseExportRecord(JSON.parse(unutf8(bytes))) === null) throw new Error("invalid export.json");
  await writeVerifiedBytes(dir, "export.json", bytes);
}

interface CopyOutcome { present: number; changed: number; obsolete: Set<string> }
/** `names`: what the folder holds, listed once and kept in step with every rename. */
interface SlotCopyCtx { dir: DirHandleLike; targetStem: string; out: CopyOutcome; names: Set<string> }

/** `from` under the name `to`: renamed in place when the browser can and nothing is in the way, else ONE verified copy (the old file goes after export.json). */
async function renameFile(ctx: SlotCopyCtx, from: string, to: string): Promise<void> {
  if (!ctx.names.has(to) && await renamedInPlace(ctx.dir, from, to)) {
    ctx.names.delete(from);
  } else {
    const src = await readBytesAt(ctx.dir, from);
    if (src === null) throw new Error(`could not read ${from}`);
    await writeVerifiedBytes(ctx.dir, to, src);
    ctx.out.obsolete.add(from);
  }
  ctx.names.add(to);
  ctx.out.changed += 1;
}

/** A renamed EPS leaves scrubbed (2026-11-24, RULE 26): no %%Title, no %AI claim, no hashed names. */
function scrubEps(src: Uint8Array, ext: string): { bytes: Uint8Array; changed: boolean } {
  if (ext !== "eps") return { bytes: src, changed: false };
  const text = unutf8(src);
  const next = stripEpsIdentity(text);
  return next === text ? { bytes: src, changed: false } : { bytes: utf8(next), changed: true };
}

/** An EPS that still carries its old identity is rewritten clean where it is (its bytes and hash follow); anything else is left untouched. */
async function scrubSlot(ctx: SlotCopyCtx, slot: Record<string, unknown>, name: string, ext: string): Promise<void> {
  if (ext !== "eps") return;
  const src = await readBytesAt(ctx.dir, name);
  const cleaned = src === null ? null : scrubEps(src, ext);
  if (cleaned === null || !cleaned.changed) return;
  await writeVerifiedBytes(ctx.dir, name, cleaned.bytes);
  ctx.out.changed += 1;
  slot.bytes = cleaned.bytes.byteLength;
  slot.hash = typeof slot.hash === "string" && slot.hash.startsWith("sha256:")
    ? `sha256:${await sha256Hex(cleaned.bytes)}`
    : await sha256Hex(cleaned.bytes);
}

async function copyOneSlot(ctx: SlotCopyCtx, slot: Record<string, unknown>): Promise<{ keep: boolean; oldStem: string }> {
  const oldName = fileNameOf(slot.path as string);
  const ext = extOf(oldName);
  if (ext === "") return { keep: true, oldStem: "" };
  const oldStem = oldName.slice(0, -(ext.length + 1));
  const newName = `${ctx.targetStem}.${ext}`;
  // the file as recorded — or already under the new name (a rename that was interrupted after it moved)
  const have = ctx.names.has(oldName) ? oldName : ctx.names.has(newName) ? newName : null;
  if (have === null) return { keep: false, oldStem };
  await scrubSlot(ctx, slot, have, ext);
  if (have !== newName) await renameFile(ctx, have, newName);
  slot.path = replaceLeaf(slot.path as string, newName);
  ctx.out.present += 1;
  return { keep: true, oldStem };
}

async function copyRecordedSlots(
  ctx: SlotCopyCtx,
  record: ExportRecord,
): Promise<string[]> {
  const outs = record.outputs as unknown as Record<string, unknown>;
  const slotStems: string[] = [];
  for (const key of OUTPUT_KEYS) {
    const slot = outs[key];
    if (!isRecord(slot) || typeof slot.path !== "string") continue;
    const res = await copyOneSlot(ctx, slot);
    if (res.oldStem !== "") slotStems.push(res.oldStem);
    if (!res.keep) outs[key] = null;
  }
  return slotStems;
}

/** A PNG beside the package under an earlier name follows it (the builder's preview copy; no record names it). */
async function copyCompanionPngs(ctx: SlotCopyCtx, prevStems: ReadonlySet<string>): Promise<void> {
  for (const prev of prevStems) {
    if (!prev || prev === ctx.targetStem || !ctx.names.has(`${prev}.png`)) continue;
    await renameFile(ctx, `${prev}.png`, `${ctx.targetStem}.png`);
  }
}

function safeParseRecord(raw: string): ExportRecord | null {
  try { return parseExportRecord(JSON.parse(raw)); } catch { return null; }
}

async function readCommittedRecord(dir: DirHandleLike | null): Promise<{ ready: boolean; record: ExportRecord | null }> {
  if (dir === null) return { ready: false, record: null };
  const raw = await readTextAt(dir, "export.json");
  const parsed = raw === null ? null : safeParseRecord(raw);
  return { ready: parsed !== null && parsed.timestamps.committedAt !== null, record: parsed };
}

function seedPrevStems(workName: string, record: ExportRecord): Set<string> {
  const baseRaw = (record.pair.base || "").replace(/\.svg$/i, "");
  return new Set<string>([workName, baseRaw, stemOf(record.pair.base || ""), record.uploadName ?? ""]);
}

async function removeObsoleteFiles(dir: DirHandleLike, obsolete: ReadonlySet<string>): Promise<void> {
  for (const oldName of obsolete) {
    try { await dir.removeEntry?.(oldName); } catch { /* ignore */ }
  }
}

async function executeDiskRename(dir: DirHandleLike, loaded: ExportRecord, args: RenameExportArgs, desiredStem: string): Promise<RenameExportResult> {
  const targetStem = await fitStemToDir(dir, desiredStem, args.workName);
  const next: ExportRecord = JSON.parse(JSON.stringify(loaded)) as ExportRecord;
  const prevStems = seedPrevStems(args.workName, next);
  const outcome: CopyOutcome = { present: 0, changed: 0, obsolete: new Set<string>() };
  const ctx: SlotCopyCtx = { dir, targetStem, out: outcome, names: new Set(await listChildNames(dir)) };
  for (const s of await copyRecordedSlots(ctx, next)) prevStems.add(s);
  await copyCompanionPngs(ctx, prevStems);
  if (outcome.present === 0 && outcome.changed === 0) {
    return { ok: true, diskRenamed: false, alreadyNamed: false, uploadName: desiredStem, record: loaded };
  }
  const metaNeedsSync = loaded.workName !== args.workName || loaded.uploadName !== targetStem;
  if (outcome.changed === 0 && !metaNeedsSync) {
    return { ok: true, diskRenamed: false, alreadyNamed: true, uploadName: targetStem, record: loaded };
  }
  next.workName = args.workName;
  next.uploadName = targetStem;
  next.timestamps.committedAt = args.now ?? new Date().toISOString();
  await commitJson(dir, next);
  await removeObsoleteFiles(dir, outcome.obsolete);
  return { ok: true, diskRenamed: true, alreadyNamed: false, uploadName: targetStem, record: next };
}

export async function renameExportPackage(args: RenameExportArgs): Promise<RenameExportResult> {
  const desiredStem = effectiveExportStem(args.workName, args.nextUploadName);
  const dir = args.exportDir === "" ? args.root : await probePath(args.root, args.exportDir);
  const loaded = await readCommittedRecord(dir);
  if (dir === null || !loaded.ready || loaded.record === null) {
    return { ok: true, diskRenamed: false, uploadName: desiredStem, record: loaded.record };
  }
  try {
    return await executeDiskRename(dir, loaded.record, args, desiredStem);
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : "could not rename exported files" };
  }
}
