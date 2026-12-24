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
// Since 2026-12-24 ALL of the app's state is in the database (state/dbstate.ts), on Folders too: every change is saved
// to the current one first; the new one takes along what it has none of (a new file: everything), keeps its own where
// it has it, and the page loads again — every tab still shows the settings of the one left behind.
import type { LibraryAnswer } from "../lib/library/client";
import type { LibraryDatabases } from "../lib/library/databases";
import { runningCount } from "../lib/runbusy";
import { followDatabase } from "../state/dbattach";
import { currentDatabase, flushState } from "../state/dbstate";
import { libraryMode } from "../state/librarymode";
import { readKey, storedKeys, writeKey } from "../state/safestorage";
import { announceLibraryChanged } from "./approvalsync";
import { pullLibraryDocs, SYNCED_STORES, pushLibraryDoc } from "./docsync";

/** Sends what waits; false = the current database did not take it. */
type Flush = () => Promise<boolean>;
const flushes = new Set<Flush>();

export function beforeDatabaseSwitch(flush: Flush): () => void {
  flushes.add(flush);
  return () => { flushes.delete(flush); };
}

async function flushed(waitMs: number): Promise<boolean> {
  if (!await flushState(waitMs)) return false;
  if (libraryMode() !== "database") return true; // on Folders nothing is ever sent
  for (const store of SYNCED_STORES) await pushLibraryDoc(store.key);
  const done = await Promise.all([...flushes].map((flush) => flush().catch(() => false)));
  return done.every(Boolean);
}

/** The app's state in the new database. One that cannot be read now is read by the page when it loads again. */
async function takeAlong(): Promise<void> {
  const before = storedKeys().map((key) => ({ key, text: readKey(key) ?? "" }));
  if (await followDatabase() !== null) return;
  for (const { key, text } of before) {
    const there = readKey(key);
    if (there === null) writeKey(key, text);
    else if (there !== text) SYNCED_STORES.find((s) => s.key === key)?.merge(there);
  }
  await flushState(60_000);
}

const reloadPage = (): void => { globalThis.location.reload(); };

export async function switchDatabase(change: () => Promise<LibraryAnswer<LibraryDatabases>>, reload = reloadPage, waitMs = 10_000): Promise<LibraryAnswer<LibraryDatabases>> {
  if (runningCount() > 0) return { ok: false, reason: "an upload, an import or another run is still running — switch when it is finished" };
  if (!await flushed(waitMs)) return { ok: false, reason: "the last changes are not saved to the current database yet — try again, or go to 📁 Folders first" };
  const got = await change();
  const before = currentDatabase();
  if (!got.ok || got.value.current === before) return got;
  if (before !== null) {
    await takeAlong();
    reload();
    return got;
  }
  await pullLibraryDocs();
  announceLibraryChanged();
  return got;
}
