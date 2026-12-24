// tools/bridge/library/databases.mjs — WHICH library database the helper works
// from, and the other ones the user has (2026-12-22, user: "add path for
// database so user can link it, say where to find it, how build new one and
// manage others"; docs/current/sor/library-db-manage.md).
//
// The choice is the helper's own (`databases.json` beside the default database),
// so it survives a restart and does not depend on the browser. Order: `--library`
// / ICONSPLITTER_LIBRARY for this run, else the kept choice, else the default.
//
// Rules: linking never creates a file and creating never overwrites one; a file
// is looked into READ-ONLY before it is opened for writing, so a database of
// another program is never touched; a refused choice leaves the current one in
// use; no file is ever deleted from here.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { LIBRARY_SCHEMA } from "./db.mjs";
import { closeLibrary, libraryAt } from "./opened.mjs";

const KNOWN_MAX = 50;
const FILE_TYPE = /\.(sqlite3?|db)$/i;
const NAME = /^[\p{L}\p{N}][\p{L}\p{N} _.()-]{0,79}$/u;
const NEEDED = ["meta", "icons", "templates", "artboards"];

const same = (a, b) => (process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b);
const isFile = (file) => { try { return statSync(file).isFile(); } catch { return false; } };
const isFolder = (at) => { try { return statSync(at).isDirectory(); } catch { return false; } };
const nameOf = (file) => path.basename(file).replace(FILE_TYPE, "");
const refuse = (reason) => { throw new Error(reason); };

/** The text the user pasted as a full path: without the quotes of Explorer's "Copy as path". */
function fullPath(raw) {
  const text = typeof raw === "string" ? raw.trim().replace(/^"(.*)"$/, "$1").trim() : "";
  if (text === "") refuse("give the database's name or its full path");
  if (/^[\\/]{2}/.test(text)) refuse("a network path cannot be used — SQLite needs a database file on this computer's own disk");
  return text;
}

function checkType(file) {
  if (!FILE_TYPE.test(file)) refuse("a database file ends in .sqlite, .sqlite3 or .db");
  return file;
}

/** What a file holds, read without changing it; `{ ok: false, reason }` when it is not one of ours. */
export async function inspect(file) {
  if (!isFile(file)) return { ok: false, reason: `no file at ${file}` };
  const notOurs = { ok: false, reason: `${path.basename(file)} is not an IconSplitter database` };
  let db;
  try {
    const { DatabaseSync } = await import("node:sqlite");
    db = new DatabaseSync(file, { readOnly: true });
    const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name));
    if (!NEEDED.every((t) => tables.has(t))) return notOurs;
    const schema = Number(db.prepare("SELECT value FROM meta WHERE key = 'schema'").get()?.value ?? 0);
    if (schema > LIBRARY_SCHEMA) return { ok: false, reason: `${path.basename(file)} was made by a newer version of the app — update the app first` };
    const count = (t) => (tables.has(t) ? db.prepare(`SELECT count(*) AS n FROM ${t}`).get().n : 0);
    return { ok: true, counts: { icons: count("icons"), templates: count("templates"), artboards: count("artboards"), usage: count("icon_usage"), packages: count("packages"), settings: count("documents") } };
  } catch (err) {
    return /not a database/i.test(String(err?.message)) ? notOurs : { ok: false, reason: `${path.basename(file)} could not be read: ${err instanceof Error ? err.message : "unknown error"}` };
  } finally {
    db?.close();
  }
}

/** The kept choice; anything unreadable or odd counts as none. */
function readSettings(file) {
  try {
    const raw = JSON.parse(readFileSync(file, "utf8"));
    const ok = (p) => typeof p === "string" && path.isAbsolute(p) && FILE_TYPE.test(p);
    return { current: ok(raw?.current) ? raw.current : null, known: Array.isArray(raw?.known) ? raw.known.filter(ok).slice(0, KNOWN_MAX) : [] };
  } catch {
    return { current: null, known: [] };
  }
}

const unique = (files) => files.filter((f, i) => files.findIndex((g) => same(f, g)) === i);

/** The database files in the default folder: found there without being linked. */
function inFolder(folder) {
  try { return readdirSync(folder).filter((n) => FILE_TYPE.test(n)).map((n) => path.join(folder, n)); } catch { return []; }
}

async function rowOf(file, current) {
  const got = await inspect(file);
  const at = isFile(file) ? statSync(file) : null;
  // recent writes sit in the log beside the file until it is folded in: both are its size
  const log = at !== null && isFile(`${file}-wal`) ? statSync(`${file}-wal`) : null;
  return { path: file, name: nameOf(file), current: same(file, current), exists: at !== null, bytes: (at?.size ?? 0) + (log?.size ?? 0),
    modifiedAt: at === null ? null : new Date(Math.max(at.mtimeMs, log?.mtimeMs ?? 0)).toISOString(), counts: got.ok ? got.counts : null, reason: got.ok ? null : got.reason };
}

const stamp = (d = new Date()) => { const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };

/** The file a "create" names: a plain name goes into the default folder. */
function newFile(raw, folder) {
  const text = fullPath(raw);
  if (path.isAbsolute(text)) {
    const file = checkType(path.resolve(text));
    return isFolder(path.dirname(file)) ? file : refuse(`the folder ${path.dirname(file)} does not exist — make it first`);
  }
  const name = text.replace(FILE_TYPE, "");
  return NAME.test(name) ? path.join(folder, `${name}.sqlite`) : refuse("a database name may hold letters, digits, spaces and _ . ( ) - only — or give a full path");
}

/** The file a "use" names: the file itself, or the library.sqlite in a folder. */
function linkedFile(raw) {
  const text = fullPath(raw);
  if (!path.isAbsolute(text)) refuse("give the database's full path (in Explorer: Shift + right-click the file, Copy as path)");
  const at = path.resolve(text);
  return isFolder(at) ? path.join(at, "library.sqlite") : checkType(at);
}

/** `pinnedFile`: the file of `--library` / ICONSPLITTER_LIBRARY, which this run starts on. */
export function createDatabases({ defaultFile, settings, pinnedFile = null }) {
  const folder = path.dirname(defaultFile);
  let kept = null; // read on the first request, never at the helper's start
  let now = pinnedFile;
  const state = () => {
    kept ??= readSettings(settings);
    now ??= kept.current ?? defaultFile;
    return kept;
  };
  const current = () => { state(); return now; };
  const save = (next) => {
    mkdirSync(path.dirname(settings), { recursive: true });
    writeFileSync(settings, JSON.stringify({ v: 1, ...next }, null, 2));
    kept = next;
  };
  /** Opened first, remembered second, switched last: whatever fails leaves the current database in use. */
  const moveTo = async (file) => {
    const before = current();
    const got = await libraryAt(file);
    if (!got.ok) refuse(got.reason);
    save({ current: file, known: unique([file, before, ...kept.known]).slice(0, KNOWN_MAX) });
    now = file;
    if (!same(before, file)) await closeLibrary(before);
  };
  return {
    current,
    /** Where the helper keeps its own files (the cache of previews). */
    folder: path.dirname(settings),
    /** Why the current file must not be opened (it would be made anew, empty), or null. */
    missing: () => (isFile(current()) || same(now, defaultFile) || now === pinnedFile ? null
      : `the database file is not there: ${now} — connect its drive, or choose another one with ⚙ Databases`),
    async list() {
      const files = unique([current(), ...inFolder(folder), ...state().known]);
      return { current: now, folder, pinned: pinnedFile !== null, databases: await Promise.all(files.map((f) => rowOf(f, now))) };
    },
    async use(raw) {
      const file = linkedFile(raw);
      const got = await inspect(file);
      if (!got.ok) refuse(got.reason);
      if (!same(file, current())) await moveTo(file);
    },
    async create(raw) {
      const file = newFile(raw, folder);
      if (existsSync(file)) refuse(`${file} already exists — link it instead, or choose another name`);
      await moveTo(file);
    },
    forget(raw) {
      const file = fullPath(raw);
      if (same(file, current())) refuse("this database is in use — switch to another one first");
      if (same(path.dirname(file), folder)) refuse("databases in the app's own folder are always listed — move the file elsewhere in Explorer to take it off");
      save({ current: state().current, known: state().known.filter((f) => !same(f, file)) });
    },
    /** One complete copy beside the database, made while it is in use. */
    async backup() {
      const file = current(), got = await libraryAt(file);
      if (!got.ok) refuse(got.reason);
      const to = path.join(path.dirname(file), "backups", `${nameOf(file)} ${stamp()}.sqlite`);
      mkdirSync(path.dirname(to), { recursive: true });
      got.lib.backup(to);
      return to;
    },
  };
}
