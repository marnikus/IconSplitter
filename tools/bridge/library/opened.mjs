// tools/bridge/library/opened.mjs — the open database files (2026-12-22, out of
// routes.mjs): each file is opened once and kept open; a failed open is not
// kept, so the next request tries again; a file the app moved away from is
// closed, which also folds its write-ahead log back into the one file.
import { forgetBackups } from "./autobackup.mjs";
import { closeCaches } from "./cache.mjs";
import { openLibrary } from "./db.mjs";
import { createFileSync } from "./filesync.mjs";
import { forgetLeases } from "./lease.mjs";

const opened = new Map();

export function libraryAt(file) {
  const kept = opened.get(file);
  if (kept !== undefined) return kept;
  const pending = openLibrary(file).then((got) => {
    if (got.ok) got.lib.folders = createFileSync(got.lib.files); else opened.delete(file);
    return got;
  });
  opened.set(file, pending);
  return pending;
}

export async function closeLibrary(file) {
  const pending = opened.get(file);
  opened.delete(file);
  const got = await pending;
  if (!got?.ok) return;
  got.lib.folders.close();
  got.lib.close();
}

/** Tests, and a helper that hands over: every open file is closed. */
export async function closeLibraries() {
  await Promise.all([...opened.keys()].map(closeLibrary));
  await closeCaches();
  forgetBackups();
  forgetLeases();
}
