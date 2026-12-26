// diskclient.ts — asks the local helper for a folder's listing and texts (2026-12-26, tools/bridge/folder/;
// docs/current/sor/folder-reading.md). Nothing throws: null = the helper cannot, and the browser reads the folder itself.
import { isRecord } from "./isrecord";

/** A folder and what is in it: `[name, size, time, …]`; a folder's size is -1, -2 = the file could not be asked. */
export type DiskDir = [path: string, entries: Array<string | number>];
export interface DiskText { size: number; mtime: number; bytes: Uint8Array<ArrayBuffer> }
/** A file to be saved, and what became of it: "none" = there is no such file, "nowhere" = nor its folder, "no" = it stays as it was. */
export interface DiskSave { path: string; text: string }
export type DiskSaved = "saved" | "none" | "nowhere" | "no";
export interface FolderClient {
  /** The helper is there and knows how to read folders. */
  ready(): Promise<boolean>;
  open(path: string, proof: string): Promise<string | null>;
  list(key: string, dirs?: readonly string[]): Promise<DiskDir[] | null>;
  read(key: string, files: readonly string[]): Promise<Array<DiskText | null> | null>;
  /** In the files' order. Only icons' own records (tools/bridge/folder/save.mjs); `make`: also one that is not there yet. */
  replace(key: string, files: readonly DiskSave[], make?: boolean): Promise<DiskSaved[] | null>;
}

/** A helper that does not answer in this time does not hold a scan: the browser goes on. */
const WAIT_MS = 30_000, READY_MS = 2000;

/** Asked a second time when the first fails: the helper closes a quiet connection, and a busy page may not have noticed yet. */
async function ask(url: string, body: unknown, ms = WAIT_MS): Promise<Response | null> {
  const signal = AbortSignal.timeout(ms);
  const send = () => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
  try { return await send().catch(send); } catch { return null; }
}

async function post(url: string, body: unknown): Promise<Response | null> {
  const res = await ask(url, body);
  return res?.ok === true ? res : null;
}

/** The answer of `/folder/read`: the head's length, the head (`[size, time]` per file, 0 = none), then the texts one after another. */
function unframe(buffer: ArrayBuffer): Array<DiskText | null> {
  const headLength = new DataView(buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, headLength))) as Array<[number, number] | 0>;
  let at = 4 + headLength;
  return head.map((h) => {
    if (h === 0) return null;
    const bytes = new Uint8Array(buffer, at, h[0]);
    at += h[0];
    return { size: h[0], mtime: h[1], bytes };
  });
}

export function folderClient(base: string): FolderClient {
  const asJson = async (route: string, body: unknown): Promise<Record<string, unknown> | null> => {
    const res = await post(`${base}/folder/${route}`, body), out: unknown = await res?.json().catch(() => null);
    return isRecord(out) ? out : null;
  };
  return {
    async ready() { return (await ask(`${base}/folder/open`, {}, READY_MS))?.status === 403; }, // asked without a folder it says no — but it says it
    async open(path, proof) { const out = await asJson("open", { path, proof }); return typeof out?.key === "string" ? out.key : null; },
    async list(key, dirs) { const out = await asJson("list", dirs === undefined ? { key } : { key, dirs }); return Array.isArray(out?.dirs) ? out.dirs as DiskDir[] : null; },
    async replace(key, files, make = false) { const out = await asJson("replace", { key, files, make }); return Array.isArray(out?.done) && out.done.length === files.length ? out.done as DiskSaved[] : null; },
    async read(key, files) {
      const res = await post(`${base}/folder/read`, { key, files });
      try { return res === null ? null : unframe(await res.arrayBuffer()); } catch { return null; }
    },
  };
}
