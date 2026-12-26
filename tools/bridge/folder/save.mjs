// tools/bridge/folder/save.mjs — writes an icon's own record in the user's folder for the page (2026-12-26,
// docs/current/sor/folder-saving.md). In the browser one such file takes ~205 ms: 1,516 decisions were 5 min 11 s. Here it is
// a copy beside the file, read back, then put in the file's place in one move: the file is always whole, the old or the new.
import { lstat, readFile, rename, rm, writeFile } from "node:fs/promises";

/** The only files the helper writes in a user's folder: an icon's decision and history. */
export const RECORD = /\.svg\.json$/i;
const MAX_CHARS = 8 * 1024 * 1024;
/** Another program (a sync client, a virus scanner) may hold the file for a moment. */
const TRIES = 6, BUSY = new Set(["EPERM", "EBUSY", "EACCES"]);

async function moveOver(copy, at) {
  for (let n = 1; ; n++) {
    try { return await rename(copy, at); } catch (err) {
      if (n === TRIES || !BUSY.has(err?.code)) throw err;
      await new Promise((done) => setTimeout(done, 20 * n));
    }
  }
}

function isRecord(text) {
  if (typeof text !== "string" || text.length > MAX_CHARS) return false;
  try { const v = JSON.parse(text); return v !== null && typeof v === "object" && !Array.isArray(v); } catch { return false; }
}

/** "saved"; "none" = there is no such file (`make`: then it is made); "no" = it stays as it was. */
export async function replaceRecord(at, text, make = false) {
  const was = await lstat(at).catch((err) => (err?.code === "ENOENT" ? null : undefined));
  if (was === null && !make) return "none";
  if (was === undefined || (was !== null && !was.isFile()) || !isRecord(text)) return "no";
  const copy = at.replace(/\.json$/i, ".tmp.json"); // the name every scan of the app leaves out
  try {
    await rm(copy, { force: true });
    await writeFile(copy, text, { flag: "wx", flush: true });
    if (await readFile(copy, "utf8") !== text) throw new Error("the copy is not what was written");
    await moveOver(copy, at);
    return "saved";
  } catch {
    await rm(copy, { force: true }).catch(() => undefined);
    return "no";
  }
}
