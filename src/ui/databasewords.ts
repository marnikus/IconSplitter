// databasewords.ts — what every tab says and shows alike while it works on 🗄 Database (2026-12-28, database-without-folders.md).
// No folder, path or file on disk is named there (2026-12-30, library-db-groups.md).
import { libraryMode } from "../state/librarymode";

export const READ_AGAIN = "↻ Read again";
export const FROM_DATABASE = "From the library database";
/** What a list says while it is read, and when that failed. `busy`: its own words for a folder. */
export const scanWords = (database: boolean, busy: string): { busy: string; failed: string } =>
  (database ? { busy: "Reading the library database…", failed: "The library database could not be read — ↻ Read again asks it once more" } : { busy, failed: "Rescan failed — the folder may be unreadable" });
/** The tooltip of ✎ File name. */
export const renameTitle = (): string =>
  (libraryMode() === "database" ? "Change the name this file is uploaded with (its metadata stays as it is)" : "Edit exported upload file name (stored in export.json only, never in metadata)");
/** Why nothing can be done yet: no folder is open — or the database has not answered. `folder`: the words for a folder. */
export const notReadYet = (folder = "Open a folder first"): string =>
  (libraryMode() === "database" ? "The library database has not been read yet — ↻ Read again asks it once more" : folder);
