// switchdb.ts — moving the app from one library database to another without
// losing anything (2026-12-22, docs/current/sor/library-db-manage.md):
//   1. not while an upload, an import or a run is going — its results belong to
//      the database it started with;
//   2. in Database mode what is not sent yet goes to the CURRENT database first
//      (`beforeDatabaseSwitch`: the builder's templates / artboards; the upload
//      records) — a database that refuses them keeps the app where it is;
//   3. the helper switches (or refuses, with its reason);
//   4. the upload records are joined with the new database's (docsync.ts) and
//      the open tabs load again.
import type { LibraryAnswer } from "../lib/library/client";
import type { LibraryDatabases } from "../lib/library/databases";
import { runningCount } from "../lib/runbusy";
import { libraryMode } from "../state/librarymode";
import { announceLibraryChanged } from "./approvalsync";
import { pullLibraryDocs, SYNCED_STORES, pushLibraryDoc } from "./docsync";

/** Sends what waits; false = the current database did not take it. */
type Flush = () => Promise<boolean>;
const flushes = new Set<Flush>();

export function beforeDatabaseSwitch(flush: Flush): () => void {
  flushes.add(flush);
  return () => { flushes.delete(flush); };
}

async function flushed(): Promise<boolean> {
  if (libraryMode() !== "database") return true; // on Folders nothing is ever sent
  for (const store of SYNCED_STORES) await pushLibraryDoc(store.key);
  const done = await Promise.all([...flushes].map((flush) => flush().catch(() => false)));
  return done.every(Boolean);
}

export async function switchDatabase(change: () => Promise<LibraryAnswer<LibraryDatabases>>): Promise<LibraryAnswer<LibraryDatabases>> {
  if (runningCount() > 0) return { ok: false, reason: "an upload, an import or another run is still running — switch when it is finished" };
  if (!await flushed()) return { ok: false, reason: "the last changes are not saved to the current database yet — try again, or go to 📁 Folders first" };
  const got = await change();
  if (!got.ok) return got;
  await pullLibraryDocs();
  announceLibraryChanged();
  return got;
}
