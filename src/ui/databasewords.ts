// databasewords.ts — what every tab says and shows alike while it works on 🗄 Database (2026-12-28, database-without-folders.md).
export const READ_AGAIN = "↻ Read again";
export const FROM_DATABASE = "From the library database · no folder is read";
/** What a list says while it is read, and when that failed. `busy`: its own words for a folder. */
export const scanWords = (database: boolean, busy: string): { busy: string; failed: string } =>
  (database ? { busy: "Reading the library database…", failed: "The library database could not be read — ↻ Read again asks it once more" } : { busy, failed: "Rescan failed — the folder may be unreadable" });
