// tools/bridge/library/pictures.mjs — the AI pictures of the database's icons, kept in a database of their own (schema 11,
// 2026-12-30, docs/current/sor/library-db-icon-files.md; user: "import to DB also all SVG versions and AI sources … store it in
// DB fully without folders support"). `pictures/<name>.sqlite` beside the library database: 13 000 pictures (5 GB for the
// user's icons) must not make the library, and its copy of every day, ten times as large. Each picture is kept once, by the
// SHA-256 of its bytes; which icon has which picture is said in the library itself (`icon_pictures`, iconfiles.mjs).
import { mkdirSync, renameSync } from "node:fs";
import path from "node:path";

const TABLES = "CREATE TABLE IF NOT EXISTS pictures (sha TEXT PRIMARY KEY, type TEXT NOT NULL, bytes BLOB NOT NULL) WITHOUT ROWID;";

function openAt(sqlite, file) {
  const db = new sqlite.DatabaseSync(file);
  try {
    db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
    db.exec(TABLES);
    return db;
  } catch (err) { db.close(); throw err; }
}

/** Where the pictures of `library` are kept; ":memory:" for a library that is not a file. */
export const picturesFileOf = (library) => (library === ":memory:" ? library : path.join(path.dirname(library), "pictures", path.basename(library)));

/** A damaged file is put aside and a new one made: the pictures can be imported again from the folders. */
function openFile(sqlite, library) {
  const file = picturesFileOf(library);
  if (file === ":memory:") return openAt(sqlite, file);
  mkdirSync(path.dirname(file), { recursive: true });
  try { return openAt(sqlite, file); } catch { renameSync(file, `${file}.damaged-${Date.now()}`); return openAt(sqlite, file); }
}

const TYPES = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif" };
/** The picture's type by its name; null = not a picture. */
export const pictureType = (name) => TYPES[path.extname(String(name)).toLowerCase()] ?? null;

/** `library`: the library database they belong to. */
export function openPictures(sqlite, library) {
  const db = openFile(sqlite, library);
  const has = db.prepare("SELECT 1 FROM pictures WHERE sha = ?");
  const put = db.prepare("INSERT INTO pictures (sha, type, bytes) VALUES (?, ?, ?) ON CONFLICT (sha) DO NOTHING");
  const get = db.prepare("SELECT type, bytes FROM pictures WHERE sha = ?");
  return {
    has: (sha) => has.get(sha) !== undefined,
    /** All of them or none. */
    putAll(list) {
      if (list.length === 0) return;
      db.exec("BEGIN");
      try { for (const p of list) put.run(p.sha, p.type, p.bytes); db.exec("COMMIT"); } catch (err) { db.exec("ROLLBACK"); throw err; }
    },
    /** `{ type, bytes }`, or null. */
    get: (sha) => { const r = get.get(String(sha)); return r === undefined ? null : { type: r.type, bytes: Buffer.from(r.bytes) }; },
    count: () => db.prepare("SELECT count(*) n FROM pictures").get().n,
    close: () => db.close(),
  };
}
