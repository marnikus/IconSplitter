// tools/bridge/library/cache.mjs — what the app can make again: split previews of Batch, the Upload tab's last scan
// (2026-12-24, docs/current/sor/state-database.md). They were in the browser's own database. The library database
// keeps no pictures (the user's rule) and is copied every day, so they get a file of their own beside it:
// `cache/previews.sqlite`. Deleting that file loses nothing but the time to make them again; a damaged one is
// thrown away and started anew.
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";

const OLD_DAYS = 120;
const TABLE = `CREATE TABLE IF NOT EXISTS cache (store TEXT NOT NULL, key TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (store, key)) WITHOUT ROWID;`;

export const cacheFileOf = (folder) => path.join(folder, "cache", "previews.sqlite");

async function connect(file) {
  const { DatabaseSync } = await import("node:sqlite");
  mkdirSync(path.dirname(file), { recursive: true });
  let db;
  try {
    db = new DatabaseSync(file);
    db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = OFF");
    db.exec(TABLE);
    db.prepare("DELETE FROM cache WHERE at < ?").run(Date.now() - OLD_DAYS * 86_400_000);
    return db;
  } catch (err) {
    db?.close();
    throw err;
  }
}

async function openCache(file) {
  let db;
  try { db = await connect(file); } catch {
    for (const end of ["", "-wal", "-shm"]) rmSync(file + end, { force: true });
    db = await connect(file);
  }
  const under = "store = ? AND substr(key, 1, length(?)) = ?"; // not LIKE: a folder's name may hold % or _
  return {
    get: (store, key) => db.prepare("SELECT text FROM cache WHERE store = ? AND key = ?").get(store, key)?.text ?? null,
    list: (store, prefix) => db.prepare(`SELECT text FROM cache WHERE ${under} ORDER BY key`).all(store, prefix, prefix).map((r) => r.text),
    put: (store, key, text) => { db.prepare("INSERT OR REPLACE INTO cache (store, key, text, at) VALUES (?, ?, ?, ?)").run(store, key, text, Date.now()); },
    remove: (store, prefix) => Number(db.prepare(`DELETE FROM cache WHERE ${under}`).run(store, prefix, prefix).changes),
    close: () => db.close(),
  };
}

const opened = new Map();
function cacheAt(file) {
  if (!opened.has(file)) opened.set(file, openCache(file).catch((err) => { opened.delete(file); throw err; }));
  return opened.get(file);
}

export async function closeCaches() {
  const all = [...opened.values()];
  opened.clear();
  for (const c of await Promise.allSettled(all)) if (c.status === "fulfilled") c.value.close();
}

const word = (v) => (typeof v === "string" ? v : "");
const WORK = {
  "/library/cache/get": (c, b) => ({ text: c.get(word(b.store), word(b.key)) }),
  "/library/cache/list": (c, b) => ({ texts: c.list(word(b.store), word(b.prefix)) }),
  "/library/cache/put": (c, b) => { c.put(word(b.store), word(b.key), word(b.text)); return { saved: 1 }; },
  "/library/cache/remove": (c, b) => ({ removed: c.remove(word(b.store), word(b.prefix)) }),
};

/** One request's answer; null = no such route. */
export async function cacheAnswer(url, body, folder) {
  const work = WORK[url];
  return work === undefined ? null : work(await cacheAt(cacheFileOf(folder)), body);
}
