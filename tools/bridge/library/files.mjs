// tools/bridge/library/files.mjs — the JSON files the app writes into the user's folders, kept in a database
// (2026-12-24, docs/current/sor/state-files.md; user: "nothing in json files only"). Approvals, versions, titles, sheets
// and export records are in files beside the icons; here is the last good text of each, packed, by folder and path.
// A file that disappears is marked, never forgotten. Which files, and when they are read: filesync.mjs.
//
// Its own file, `files/<name>.sqlite` beside the library database: thousands of copies (60 MB for the user's folders) of
// what is on the disk anyway must not make the library, and its copy of every day, ten times as large.
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { deflate, inflateSync } from "node:zlib";
import { promisify } from "node:util";

const pack = promisify(deflate);

/** The texts are apart from the list: the list is read often, and must not drag them along. */
const TABLES = `
CREATE TABLE IF NOT EXISTS files (id INTEGER PRIMARY KEY, root TEXT NOT NULL, path TEXT NOT NULL, size INTEGER NOT NULL, mtime REAL NOT NULL, seen_at TEXT NOT NULL, gone_at TEXT, UNIQUE (root, path));
CREATE TABLE IF NOT EXISTS bodies (id INTEGER PRIMARY KEY, body BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS roots (root TEXT PRIMARY KEY, used_at TEXT NOT NULL, checked_at TEXT, note TEXT);
`;

function openAt(sqlite, file) {
  const db = new sqlite.DatabaseSync(file);
  try {
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("PRAGMA synchronous = NORMAL");
    db.exec(TABLES);
    return db;
  } catch (err) { db.close(); throw err; }
}

/** The app's settings must never wait for these copies: a damaged file is put aside, and without any file they last until the helper ends. */
function openFile(sqlite, library) {
  const file = path.join(path.dirname(library), "files", path.basename(library));
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    try { return openAt(sqlite, file); } catch { renameSync(file, `${file}.damaged-${Date.now()}`); return openAt(sqlite, file); }
  } catch (err) {
    console.warn(`the copies of the JSON files cannot be kept: ${err instanceof Error ? err.message : "unknown error"}`);
    return openAt(sqlite, ":memory:");
  }
}

/** `library`: the library database it belongs to. Paths are relative to the root, with "/". */
export function openFiles(sqlite, library) {
  const db = openFile(sqlite, library);
  const put = db.prepare(`INSERT INTO files (root, path, size, mtime, seen_at, gone_at) VALUES (?, ?, ?, ?, ?, NULL)
    ON CONFLICT (root, path) DO UPDATE SET size = excluded.size, mtime = excluded.mtime, seen_at = excluded.seen_at, gone_at = NULL RETURNING id`);
  const putBody = db.prepare("INSERT INTO bodies (id, body) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET body = excluded.body");
  const mark = db.prepare("UPDATE files SET gone_at = ? WHERE root = ? AND path = ? AND gone_at IS NULL");
  const back = db.prepare("UPDATE files SET gone_at = NULL WHERE id = ?");
  const gone = (root) => db.prepare("SELECT path FROM files WHERE root = ? AND gone_at IS NOT NULL").all(root).map((r) => r.path);
  const now = () => new Date().toISOString();
  /** Its folder is still there, so the file was lost, not removed with everything around it. */
  const lost = (root) => gone(root).filter((p) => { const at = path.join(root, p); return existsSync(path.dirname(at)) && !existsSync(at); });
  const inOneStep = (work) => {
    db.exec("BEGIN");
    try { work(); db.exec("COMMIT"); } catch (err) { db.exec("ROLLBACK"); throw err; }
  };
  const count = (r) => {
    const removed = gone(r.root).filter((p) => !existsSync(path.dirname(path.join(r.root, p)))).length;
    return { root: r.root, files: r.files, missing: lost(r.root).length, gone: removed, checkedAt: r.checked_at, note: r.note };
  };

  const has = db.prepare("SELECT 1 FROM files WHERE root = ? AND path = ?");

  return {
    /** Whether this file is, or was, in the list of a root. */
    has: (root, rel) => has.get(root, rel) !== undefined,
    roots: () => db.prepare("SELECT root FROM roots ORDER BY used_at DESC").all().map((r) => r.root),
    useRoot(root) { db.prepare("INSERT INTO roots (root, used_at) VALUES (?, ?) ON CONFLICT (root) DO UPDATE SET used_at = excluded.used_at").run(root, now()); },
    checked(root, note) { db.prepare("UPDATE roots SET note = ?, checked_at = coalesce(?, checked_at) WHERE root = ?").run(note, note === null ? now() : null, root); },
    /** What is known of a root: path → size and time, to read only what changed. */
    known: (root) => new Map(db.prepare("SELECT path, size, mtime, gone_at FROM files WHERE root = ?").all(root).map((r) => [r.path, { size: r.size, mtime: r.mtime, gone: r.gone_at !== null }])),
    /** `stopped()`: the database was closed while the texts were packed. */
    async save(root, list, stopped) {
      const packed = await Promise.all(list.map(async (f) => ({ ...f, body: await pack(f.text) })));
      if (packed.length > 0 && !stopped()) inOneStep(() => { for (const f of packed) putBody.run(put.get(root, f.path, f.size, f.mtime, now()).id, f.body); });
    },
    markGone(root, paths) {
      if (paths.length > 0) inOneStep(() => { for (const p of paths) mark.run(now(), root, p); });
    },
    status: () => db.prepare(`SELECT r.root, r.checked_at, r.note, (SELECT count(*) FROM files f WHERE f.root = r.root AND f.gone_at IS NULL) AS files FROM roots r ORDER BY r.used_at DESC`).all().map(count),
    /** Writes the lost ones again; `wx`: a file that is there is never written over. */
    restore(root) {
      let restored = 0;
      for (const p of lost(root)) {
        const at = path.join(root, p);
        if (path.relative(root, at).startsWith("..")) continue;
        const row = db.prepare("SELECT id, body FROM bodies JOIN files USING (id) WHERE root = ? AND path = ?").get(root, p);
        try { writeFileSync(at, inflateSync(row.body), { flag: "wx" }); back.run(row.id); restored += 1; } catch { /* it is there again, or cannot be written: it stays in the list */ }
      }
      return restored;
    },
    close: () => db.close(),
  };
}
