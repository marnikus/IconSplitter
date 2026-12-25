// icontransfer.ts — all files of ONE icon to an FTPS/SFTP stock, or none of them (2026-12-25, filegate.ts): every file
// is read (or drawn, or packed) before the first one goes, and once one was refused the rest stays here. Only a
// connection that ends between two files can still leave half an icon there; it gets no badge then (statusflush.ts), so
// the next run sends it whole again. Cancel stops between icons, or the first file of one — never after it.

import { uploadBridgeFtps, type BridgeUploadResult } from "../lib/stockupload/bridgeclient";
import type { FtpCredentials } from "../lib/stockupload/credvault";
import type { PlannedTransfer } from "../lib/stockupload/plan";
import { rf123StopReason } from "../lib/stockupload/rf123";
import type { ExportedItem, StockFtpPreset } from "../lib/stockupload/types";
import type { UploadBatchDeps } from "./batchtypes";
import { resolveTransferBytes, type TransferPayload } from "./transferpayload";

/** One file of the icon; `fileName` may be the shuffled one the site receives. */
export interface IconFile { task: PlannedTransfer; fileName: string }
export type FileResult = { ok: true } | { ok: false; reason: string; code?: string };

export interface IconSendCtx {
  target: StockFtpPreset;
  creds: FtpCredentials;
  sessionKey: string;
  combine: boolean;
  itemsById: ReadonlyMap<string, ExportedItem>;
  deps: UploadBatchDeps;
}

const AGAIN_MS = 1000;

/** The line broke, or the server said "try again" (an FTP reply 4xx) — not a refusal of this file or of the sign-in. */
const lineBroke = (code: string, reason: string): boolean =>
  code === "network" || code === "timeout" || (code === "ftp" && /: 4\d\d\b/.test(reason));

/**
 * FTPS and FTP (Shutterstock, 123RF): a file whose connection broke goes once more. The helper has dropped that connection, so this
 * is a new one, and the same name replaces what had arrived. In November up to 38 % of a run was lost this way.
 */
async function sendOnceMore(ctx: IconSendCtx, signal: AbortSignal | undefined, send: () => Promise<BridgeUploadResult>): Promise<BridgeUploadResult> {
  const first = await send();
  if (first.ok || !ctx.target.protocol.startsWith("ftp") || !lineBroke(first.code, first.reason) || signal?.aborted) return first;
  await new Promise((resolve) => { setTimeout(resolve, AGAIN_MS); });
  return signal?.aborted ? first : send();
}

/** One file on the wire; without a `signal` it is finished whatever the user presses. */
async function sendFile(file: IconFile, bytes: Uint8Array, ctx: IconSendCtx, signal?: AbortSignal): Promise<FileResult> {
  const upload = ctx.deps.uploadFn ?? uploadBridgeFtps;
  const res = await sendOnceMore(ctx, signal, () => upload({
    bridgeUrl: ctx.deps.bridgeUrl, preset: ctx.target, creds: ctx.creds,
    fileName: file.fileName, bytes, sessionKey: ctx.sessionKey, signal,
  }));
  if (res.ok) return { ok: true };
  if (res.code === "cert" && res.serverCertSha256) ctx.deps.onCertWarning?.(ctx.target.id, res.serverCertSha256);
  return { ok: false, reason: res.reason, code: res.code };
}

/** One file of the icon with its bytes, or why there are none. */
interface ReadFile { file: IconFile; payload: TransferPayload }
type Settle = (file: IconFile, res: FileResult) => void;

async function readFiles(files: readonly IconFile[], ctx: IconSendCtx): Promise<ReadFile[]> {
  const out: ReadFile[] = [];
  for (const file of files) {
    const item = ctx.itemsById.get(file.task.itemId);
    out.push({ file, payload: item ? await resolveTransferBytes(ctx.deps.root, item, file.task, ctx.combine) : { ok: false, reason: "item no longer present" } });
  }
  return out;
}

const notSent = (why: string): FileResult => ({ ok: false, reason: `not sent: ${why}` });

/** The files one after another; the first one that does not arrive keeps the ones after it here. */
async function sendFiles(ready: ReadonlyArray<{ file: IconFile; bytes: Uint8Array }>, ctx: IconSendCtx, settle: Settle): Promise<string | null> {
  for (const [k, { file, bytes }] of ready.entries()) {
    const res = await sendFile(file, bytes, ctx, k === 0 ? ctx.deps.signal : undefined);
    const stop = res.ok ? null : rf123StopReason(ctx.target, res);
    settle(file, stop === null ? res : { ok: false, reason: stop });
    if (res.ok) continue;
    const cancelled = k === 0 && ctx.deps.signal.aborted;
    for (const late of cancelled ? [] : ready.slice(k + 1)) settle(late.file, notSent(stop ?? `${file.task.fileName} did not arrive`));
    return stop;
  }
  return null;
}

/**
 * Sends one icon and tells each file's end to `settle`. `stopped`: the stock said earlier that no other file can arrive
 * (rf123.ts) — each file is told why. Answers that reason for the icons after this one, or null.
 */
export async function sendIcon(files: readonly IconFile[], ctx: IconSendCtx, stopped: string | null, settle: Settle): Promise<string | null> {
  if (stopped !== null) { for (const file of files) settle(file, notSent(stopped)); return stopped; }
  const read = await readFiles(files, ctx);
  const ready = read.flatMap(({ file, payload }) => (payload.ok ? [{ file, bytes: payload.bytes }] : []));
  if (ready.length === read.length) return sendFiles(ready, ctx, settle);
  const bad = read.filter((r) => !r.payload.ok).map((r) => r.file.task.fileName).join(", ");
  for (const { file, payload } of read) settle(file, payload.ok ? notSent(`${bad} is missing, and ${ctx.target.name} gets all files of an icon or none`) : payload);
  return null;
}
