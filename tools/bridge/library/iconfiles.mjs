// tools/bridge/library/iconfiles.mjs — every SVG version and every AI picture of the database's icons, taken from the folders
// into the database (schema 11, 2026-12-30, docs/current/sor/library-db-icon-files.md; user: "import to DB also all SVG
// versions and AI sources in Generate SVG tab. and store it in BD fully without folders support").
//   icon_drawings   an icon's SVG versions as its pair document names them, read from their files (all of them, no limit)
//   icon_pictures   which AI picture (the AI source, the original, each regenerated one) an icon has: path → SHA-256;
//                   the bytes are in the pictures file (pictures.mjs)
// Only icons the database has are read: nothing here adds an icon, approves one or changes one (user rule, 2026-12-30:
// "never reapprove anything from the folders"). A file read again is skipped when its size and time are the same.
// The files are found in the folder the icon was taken from (`icons.folder`), or in its `_split_output`: under the path the
// record names, else from its dated folder on (a record may have other folders in front of it). An icon that was copied
// without its pictures has them from the folder it was made in: there the AI source is exactly the one the record names.
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { basePicture } from "./basepicture.mjs";
import { pictureType } from "./pictures.mjs";
import { undoc } from "./values.mjs";

export const ICON_FILE_TABLES = `
CREATE TABLE IF NOT EXISTS icon_drawings (
  icon_id TEXT NOT NULL, version INTEGER NOT NULL, path TEXT NOT NULL, svg TEXT NOT NULL, size INTEGER NOT NULL, mtime REAL NOT NULL, imported_at TEXT NOT NULL,
  PRIMARY KEY (icon_id, version)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS icon_pictures (
  icon_id TEXT NOT NULL, path TEXT NOT NULL, sha TEXT NOT NULL, size INTEGER NOT NULL, mtime REAL NOT NULL, imported_at TEXT NOT NULL,
  PRIMARY KEY (icon_id, path)) WITHOUT ROWID;
`;

/** The largest file taken: anything bigger is not an icon's drawing or picture. */
const MAX_FILE = 64 * 1024 * 1024;
const isFull = (folder) => /^([A-Za-z]:|\\\\|\/)/.test(folder);

/** Where the icon's files may lie: its folder, and the app's output folder in it. */
export const rootsOf = (folder) => (typeof folder === "string" && isFull(folder) ? [folder, path.join(folder, "_split_output")] : []);

const done = (v) => v !== null && typeof v === "object" && (v.status === undefined || v.status === "done");
const relOf = (v) => (typeof v === "string" && v !== "" ? v : null);

/** What the pair document names: each SVG version but the current one (the icon itself), and every AI picture. */
export function filesOfPair(pair, current) {
  if (pair === null || typeof pair !== "object") return { drawings: [], pictures: [] };
  const drawings = (Array.isArray(pair.versions) ? pair.versions : [])
    .filter((v) => Number.isInteger(v?.version) && v.version !== current && relOf(v.svgPath)?.toLowerCase().endsWith(".svg"))
    .map((v) => ({ version: v.version, rel: v.svgPath }));
  const named = [pair.ai?.relPath, pair.source?.relPath, ...(Array.isArray(pair.imageVersions) ? pair.imageVersions.filter(done).map((v) => v.file) : [])];
  const pictures = [...new Set(named.map(relOf).filter((rel) => rel !== null && pictureType(rel) !== null))];
  return { drawings, pictures };
}

/** The path of a file as the record names it, and from the app's dated folder on (`2026-11/2026-11-09/…`). */
function pathsOf(rel) {
  const dated = /(?:^|\/)(\d{4}-\d\d\/\d{4}-\d\d-\d\d\/.+)$/.exec(rel.replaceAll("\\", "/"))?.[1];
  return dated === undefined || dated === rel ? [rel] : [rel, dated];
}

/** The file of `rel` in the first root that has it, never outside a root; null = none has it. */
async function findFile(roots, rel) {
  for (const [root, at] of pathsOf(rel).flatMap((p) => roots.map((r) => [r, p]))) {
    const file = path.resolve(root, at), inside = path.relative(root, file);
    if (inside === "" || inside.startsWith("..") || path.isAbsolute(inside)) continue;
    try {
      const s = await stat(file);
      if (s.isFile() && s.size <= MAX_FILE) return { file, size: s.size, mtime: s.mtimeMs };
    } catch { /* not in this root */ }
  }
  return null;
}

const same = (had, found) => had !== undefined && had.size === found.size && had.mtime === found.mtime;
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** Where this icon was made, when it is a copy of one in another folder: the AI source there has the size and time the record names. */
async function madeIn(ai, folders) {
  const rel = relOf(ai?.relPath);
  for (const folder of rel === null ? [] : folders()) {
    const roots = rootsOf(folder), found = await findFile(roots, rel);
    if (found !== null && `${found.size}:${Math.floor(found.mtime)}` === ai.fingerprint) return roots;
  }
  return [];
}

/** Looks in the icon's own folder; the first file that is not there asks where it was made. */
function finderOf(row, pair, folders) {
  const roots = rootsOf(row.folder);
  let made = null;
  return async (rel) => (await findFile(roots, rel)) ?? findFile(made ??= await madeIn(pair?.ai, folders), rel);
}

/** A style icon's base picture, when its base icon is not in the database: the path the base's record names, or none. */
async function baseOf(row, ai, { find, known }) {
  const [base, style] = row.id.split("~"), own = style === undefined || known.icon(base) || relOf(ai?.relPath) === null ? null : await find(ai.relPath);
  const rel = own === null ? null : await basePicture(own.file);
  return relOf(rel) === null || pictureType(rel) === null || (await find(rel)) === null ? [] : [rel];
}

/** One icon's files that are new or changed since they were read; `missing`: named, but no file was found. */
async function readIcon(row, known) {
  const pair = undoc(row.pair_json), { drawings, pictures } = filesOfPair(pair, row.version), find = finderOf(row, pair, known.folders);
  const out = { id: row.id, drawings: [], pictures: [], missing: 0, kept: 0 };
  for (const d of drawings) {
    const found = await find(d.rel);
    if (found === null) out.missing += 1;
    else if (same(known.drawing(row.id, d.version), found)) out.kept += 1;
    else out.drawings.push({ version: d.version, rel: d.rel, ...found, svg: await readFile(found.file, "utf8") });
  }
  for (const rel of new Set([...pictures, ...await baseOf(row, pair?.ai, { find, known })])) {
    const found = await find(rel);
    if (found === null) out.missing += 1;
    else if (same(known.picture(row.id, rel), found)) out.kept += 1;
    else { const bytes = await readFile(found.file); out.pictures.push({ rel, ...found, bytes, sha: sha256(bytes), type: pictureType(rel) }); }
  }
  return out;
}

function statements(db) {
  return {
    icon: db.prepare("SELECT id, folder, version, pair_json FROM icons WHERE id = ?"),
    folders: db.prepare("SELECT DISTINCT folder FROM icons WHERE folder <> ''"),
    drawing: db.prepare("SELECT size, mtime FROM icon_drawings WHERE icon_id = ? AND version = ?"),
    picture: db.prepare("SELECT size, mtime, sha FROM icon_pictures WHERE icon_id = ? AND path = ?"),
    putDrawing: db.prepare(`INSERT INTO icon_drawings (icon_id, version, path, svg, size, mtime, imported_at) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (icon_id, version) DO UPDATE SET path = excluded.path, svg = excluded.svg, size = excluded.size, mtime = excluded.mtime, imported_at = excluded.imported_at`),
    putPicture: db.prepare(`INSERT INTO icon_pictures (icon_id, path, sha, size, mtime, imported_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (icon_id, path) DO UPDATE SET sha = excluded.sha, size = excluded.size, mtime = excluded.mtime, imported_at = excluded.imported_at`),
  };
}

/** What was read is written: the pictures' bytes first, then which icon has them. */
function writeRead(ctx, read) {
  const { s, step, pictures, history } = ctx, at = new Date().toISOString();
  pictures.putAll(read.flatMap((r) => r.pictures.filter((p) => !pictures.has(p.sha))));
  step(() => {
    for (const r of read) {
      for (const d of r.drawings) s.putDrawing.run(r.id, d.version, d.rel, d.svg, d.size, d.mtime, at);
      for (const p of r.pictures) s.putPicture.run(r.id, p.rel, p.sha, p.size, p.mtime, at);
    }
  });
  for (const r of read) if (r.drawings.length + r.pictures.length > 0) history.changed(r.id);
}

const emptyCount = () => ({ icons: 0, notInDatabase: 0, drawings: 0, pictures: 0, kept: 0, missing: 0 });

function counted(read, notThere) {
  const c = emptyCount();
  c.notInDatabase = notThere;
  for (const r of read) {
    c.icons += 1; c.drawings += r.drawings.length; c.pictures += r.pictures.length; c.kept += r.kept; c.missing += r.missing;
  }
  return c;
}

/** `ctx`: db, step, history (history.mjs) and the pictures file (pictures.mjs). */
export function createIconFiles({ db, step, history, pictures }) {
  const s = statements(db);
  /** What the database knows, for one import: the folders are asked for once, and only when a file is not where it should be. */
  const knownNow = () => { let all = null; return { icon: (id) => s.icon.get(id) !== undefined, drawing: (id, v) => s.drawing.get(id, v), picture: (id, rel) => s.picture.get(id, rel), folders: () => (all ??= s.folders.all().map((r) => r.folder)) }; };
  let stopped = false, queue = Promise.resolve();
  /** The files of these icons, into the database. Answers how many were taken, kept as they were, or not found. */
  async function importFiles(ids) {
    const rows = [...new Set(ids)].map((id) => s.icon.get(String(id))).filter((r) => r !== undefined);
    const read = [], known = knownNow();
    for (const row of rows) read.push(await readIcon(row, known));
    if (!stopped) writeRead({ s, step, pictures, history }, read);
    return counted(read, new Set(ids).size - rows.length);
  }
  return {
    importFiles,
    /** After a save of icons (✓ Approve, a changed icon): their files follow, one save after the other; a failure is only logged. */
    later(ids) {
      if (ids.length === 0) return;
      queue = queue.then(() => (stopped ? null : importFiles(ids))).catch((err) => console.warn(`the files of saved icons were not imported: ${err instanceof Error ? err.message : "unknown error"}`));
    },
    /** An AI picture of an icon: `{ type, bytes }`, or null. */
    pictureOf(id, rel) {
      const r = s.picture.get(String(id), String(rel));
      return r === undefined ? null : pictures.get(r.sha);
    },
    counts: () => ({ drawings: db.prepare("SELECT count(*) n FROM icon_drawings").get().n, pictures: db.prepare("SELECT count(*) n FROM icon_pictures").get().n }),
    /** Waits for the imports that follow saves. */
    settled: () => queue,
    /** Waits for the saves' imports; nothing more is written after it. */
    stop: () => { stopped = true; return queue; },
  };
}
