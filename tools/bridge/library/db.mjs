// tools/bridge/library/db.mjs — the helper-owned library database (2026-12-18,
// docs/current/sor/library-db.md). One SQLite file on the user's own disk keeps
// every APPROVED icon (its SVG code, metadata, usage and its whole pair / export
// / index documents), every sheet template and every final artboard — so the app
// can work from it without a browser folder permission, and nothing depends on
// the browser's own storage. The folder method stays; this is the second option.
//
// Every table keeps the item's WHOLE document as JSON beside the columns that
// are searched, so nothing a JSON file holds is lost if the file goes.
// SQLite is Node's own (`node:sqlite`, no package to install); a Node without
// it gets a reason, never a crash. Nothing here logs a document's content.

import { mkdirSync } from "node:fs";
import path from "node:path";
import { createJournal, JOURNAL_TABLE } from "./journal.mjs";

export const LIBRARY_SCHEMA = 4;

/** Columns added after schema 1 — a file made earlier gains them when it is opened (its rows keep NULL there). */
const ADDED_COLUMNS = [["icons", "asset_json", "TEXT"]];

const TABLES = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS icons (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, label TEXT NOT NULL, style TEXT NOT NULL, category TEXT NOT NULL,
  svg TEXT NOT NULL, fingerprint TEXT NOT NULL, version INTEGER NOT NULL,
  title TEXT NOT NULL, description TEXT NOT NULL, tags TEXT NOT NULL,
  pair_json TEXT, export_json TEXT, index_json TEXT,
  source_root TEXT NOT NULL, source_path TEXT NOT NULL, approved_at TEXT NOT NULL, updated_at TEXT NOT NULL, asset_json TEXT);
CREATE TABLE IF NOT EXISTS icon_usage (
  icon_id TEXT NOT NULL, artboard_id TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (icon_id, artboard_id));
CREATE TABLE IF NOT EXISTS templates (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, folder TEXT, json TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS artboards (
  id TEXT PRIMARY KEY, template_id TEXT NOT NULL, name TEXT NOT NULL, folder TEXT, exported_at TEXT, upload_name TEXT,
  json TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS artboards_by_template ON artboards (template_id);
CREATE TABLE IF NOT EXISTS documents (key TEXT PRIMARY KEY, text TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS packages (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, export_dir TEXT NOT NULL, stem TEXT NOT NULL,
  record_json TEXT NOT NULL, svg TEXT NOT NULL, eps_b64 TEXT, sheet_json TEXT, updated_at TEXT NOT NULL);
`;

const text = (v, fallback = "") => (typeof v === "string" ? v : fallback);
const orNull = (v) => (typeof v === "string" && v !== "" ? v : null);
const doc = (v) => (v === null || v === undefined ? null : JSON.stringify(v));
const undoc = (v) => (v === null || v === undefined ? null : JSON.parse(v));

/** What an icon must be before a single row is written. */
function checkIcon(raw) {
  if (raw === null || typeof raw !== "object") throw new Error("an icon must be an object");
  if (typeof raw.id !== "string" || raw.id === "" || raw.id.length > 300) throw new Error("an icon needs an id");
  if (typeof raw.svg !== "string" || !/<svg[\s>]/.test(raw.svg)) throw new Error(`icon ${raw.id}: its SVG code is missing`);
  return raw;
}

function checkItem(raw, what) {
  if (raw === null || typeof raw !== "object" || typeof raw.id !== "string" || raw.id === "") throw new Error(`${what} needs an id`);
  if (raw.json === null || typeof raw.json !== "object") throw new Error(`${what} ${raw.id}: its document is missing`);
  return raw;
}

const ICON_SQL = `INSERT INTO icons (id, name, label, style, category, svg, fingerprint, version, title, description, tags,
  pair_json, export_json, index_json, source_root, source_path, approved_at, updated_at, asset_json)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT (id) DO UPDATE SET name = excluded.name, label = excluded.label, style = excluded.style, category = excluded.category,
  svg = excluded.svg, fingerprint = excluded.fingerprint, version = excluded.version, title = excluded.title,
  description = excluded.description, tags = excluded.tags, pair_json = excluded.pair_json, export_json = excluded.export_json,
  index_json = excluded.index_json, source_root = excluded.source_root, source_path = excluded.source_path,
  approved_at = excluded.approved_at, updated_at = excluded.updated_at, asset_json = excluded.asset_json`;

function iconValues(i, now) {
  return [i.id, text(i.name, i.id), text(i.label, i.id), text(i.style), text(i.category), i.svg, text(i.fingerprint),
    Number.isInteger(i.version) ? i.version : 1, text(i.title), text(i.description), JSON.stringify(Array.isArray(i.tags) ? i.tags.filter((t) => typeof t === "string") : []),
    doc(i.pair), doc(i.exportRecord), doc(i.index), text(i.sourceRoot), text(i.sourcePath), text(i.approvedAt, now), now, doc(i.asset)];
}

/** All of `work` or none of it. */
function inOneStep(db, work) {
  db.exec("BEGIN");
  try { const out = work(); db.exec("COMMIT"); return out; } catch (err) { db.exec("ROLLBACK"); throw err; }
}

/** An icon as `putIcons` takes it — what the journal keeps and writes back; null when it is not there. */
function snapIcon(db, id) {
  const r = db.prepare("SELECT * FROM icons WHERE id = ?").get(id);
  if (r === undefined) return null;
  const usage = db.prepare("SELECT artboard_id, at FROM icon_usage WHERE icon_id = ? ORDER BY at, artboard_id").all(id).map((u) => ({ artboardId: u.artboard_id, at: u.at }));
  return { id: r.id, name: r.name, label: r.label, style: r.style, category: r.category, svg: r.svg, fingerprint: r.fingerprint, version: r.version,
    title: r.title, description: r.description, tags: JSON.parse(r.tags), pair: undoc(r.pair_json), exportRecord: undoc(r.export_json), index: undoc(r.index_json),
    usage, sourceRoot: r.source_root, sourcePath: r.source_path, approvedAt: r.approved_at, asset: undoc(r.asset_json) };
}

const snapTemplate = (db, id) => {
  const r = db.prepare("SELECT id, name, folder, json FROM templates WHERE id = ?").get(id);
  return r === undefined ? null : { id: r.id, name: r.name, folder: r.folder, json: JSON.parse(r.json) };
};

const snapArtboard = (db, id) => {
  const r = db.prepare("SELECT id, template_id, name, folder, exported_at, upload_name, json FROM artboards WHERE id = ?").get(id);
  return r === undefined ? null : { id: r.id, templateId: r.template_id, name: r.name, folder: r.folder, exportedAt: r.exported_at, uploadName: r.upload_name, json: JSON.parse(r.json) };
};

const strings = (list) => list.filter((id) => typeof id === "string");

function putIcons(db, journal, list) {
  const icons = list.map(checkIcon);
  const now = new Date().toISOString();
  const put = db.prepare(ICON_SQL);
  const clear = db.prepare("DELETE FROM icon_usage WHERE icon_id = ?");
  const use = db.prepare("INSERT OR REPLACE INTO icon_usage (icon_id, artboard_id, at) VALUES (?, ?, ?)");
  return inOneStep(db, () => journal.track("icon", icons.map((i) => i.id), (id) => snapIcon(db, id), () => {
    for (const i of icons) {
      put.run(...iconValues(i, now));
      if (!Array.isArray(i.usage)) continue; // usage not given: what is known stays
      clear.run(i.id);
      for (const u of i.usage) if (typeof u?.artboardId === "string") use.run(i.id, u.artboardId, text(u.at, now));
    }
    return icons.length;
  }));
}

/** Icons leave with their usage (an approval taken back); answers how many were there. */
function removeIcons(db, journal, ids) {
  const list = strings(ids);
  const drop = db.prepare("DELETE FROM icons WHERE id = ?");
  const unuse = db.prepare("DELETE FROM icon_usage WHERE icon_id = ?");
  return inOneStep(db, () => journal.track("icon", list, (id) => snapIcon(db, id), () => {
    let n = 0;
    for (const id of list) { n += Number(drop.run(id).changes); unuse.run(id); }
    return n;
  }));
}

function listIcons(db) {
  const used = new Map();
  for (const u of db.prepare("SELECT icon_id, artboard_id, at FROM icon_usage ORDER BY at, artboard_id").all()) {
    used.set(u.icon_id, [...(used.get(u.icon_id) ?? []), { artboardId: u.artboard_id, at: u.at }]);
  }
  const rows = db.prepare(`SELECT id, name, label, style, category, length(svg) AS svg_bytes, fingerprint, version, title, description, tags,
    source_root, source_path, approved_at, updated_at, export_json IS NOT NULL AS exported, asset_json FROM icons ORDER BY source_path, id`).all();
  return rows.map((r) => iconRow(r, used.get(r.id) ?? []));
}

/** One listed icon: everything but its SVG code and its three documents. `asset`: the builder's own row for it (schema 2). */
function iconRow(r, usage) {
  return ({
    id: r.id, name: r.name, label: r.label, style: r.style, category: r.category, svgBytes: r.svg_bytes, fingerprint: r.fingerprint,
    version: r.version, title: r.title, description: r.description, tags: JSON.parse(r.tags), sourceRoot: r.source_root,
    sourcePath: r.source_path, approvedAt: r.approved_at, updatedAt: r.updated_at, exported: r.exported === 1,
    asset: undoc(r.asset_json), usage, usedIn: usage.map((u) => u.artboardId),
  });
}

/** Every icon's similarity index document, by icon id (icons without one are left out). */
function iconIndexes(db) {
  const out = {};
  for (const r of db.prepare("SELECT id, index_json FROM icons WHERE index_json IS NOT NULL").all()) out[r.id] = JSON.parse(r.index_json);
  return out;
}

/** The real icons an EXPORTED artboard counted (its `countedIds`, else what is placed); none before its first export. */
function usedIconsOf(a) {
  if (orNull(a.exportedAt) === null) return [];
  const ids = Array.isArray(a.json.countedIds) && a.json.countedIds.length > 0 ? a.json.countedIds : a.json.placedIds;
  return [...new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === "string" && id !== "" && !id.startsWith("~empty:")))];
}

function iconSvgs(db, ids) {
  const get = db.prepare("SELECT svg FROM icons WHERE id = ?");
  const out = {};
  for (const id of ids) { const row = typeof id === "string" ? get.get(id) : undefined; if (row !== undefined) out[id] = row.svg; }
  return out;
}

function iconDocs(db, id) {
  const row = db.prepare("SELECT pair_json, export_json, index_json FROM icons WHERE id = ?").get(id);
  return row === undefined ? null : { pair: undoc(row.pair_json), exportRecord: undoc(row.export_json), index: undoc(row.index_json) };
}

function putTemplates(db, journal, { items = [], remove = [] }) {
  const list = items.map((t) => checkItem(t, "a template"));
  const now = new Date().toISOString();
  const put = db.prepare(`INSERT INTO templates (id, name, folder, json, updated_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET name = excluded.name, folder = excluded.folder, json = excluded.json, updated_at = excluded.updated_at`);
  const drop = db.prepare("DELETE FROM templates WHERE id = ?");
  return inOneStep(db, () => journal.track("template", [...list.map((t) => t.id), ...strings(remove)], (id) => snapTemplate(db, id), () => {
    for (const t of list) put.run(t.id, text(t.name, t.id), orNull(t.folder), JSON.stringify(t.json), now);
    for (const id of strings(remove)) drop.run(id);
    return list.length;
  }));
}

function putArtboards(db, journal, { items = [], remove = [] }) {
  const list = items.map((a) => checkItem(a, "an artboard"));
  const now = new Date().toISOString();
  const put = db.prepare(`INSERT INTO artboards (id, template_id, name, folder, exported_at, upload_name, json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET template_id = excluded.template_id, name = excluded.name, folder = excluded.folder,
    exported_at = excluded.exported_at, upload_name = excluded.upload_name, json = excluded.json, updated_at = excluded.updated_at`);
  const drop = db.prepare("DELETE FROM artboards WHERE id = ?");
  // usage follows the artboard (schema 2): its icons are used once it is exported — rewritten with every save of it
  const unuse = db.prepare("DELETE FROM icon_usage WHERE artboard_id = ?");
  const use = db.prepare("INSERT OR REPLACE INTO icon_usage (icon_id, artboard_id, at) VALUES (?, ?, ?)");
  return inOneStep(db, () => journal.track("artboard", [...list.map((a) => a.id), ...strings(remove)], (id) => snapArtboard(db, id), () => {
    for (const a of list) {
      put.run(a.id, text(a.templateId), text(a.name, a.id), orNull(a.folder), orNull(a.exportedAt), orNull(a.uploadName), JSON.stringify(a.json), now);
      unuse.run(a.id);
      for (const iconId of usedIconsOf(a)) use.run(iconId, a.id, a.exportedAt);
    }
    for (const id of strings(remove)) drop.run(id);
    return list.length;
  }));
}

/** A package as `putPackages` takes it: its export record, SVG code and EPS (base64) — never an image. */
function checkPackage(raw) {
  if (raw === null || typeof raw !== "object" || typeof raw.id !== "string" || raw.id === "") throw new Error("a package needs an id");
  if (raw.record === null || typeof raw.record !== "object") throw new Error(`package ${raw.id}: its export record is missing`);
  if (typeof raw.svg !== "string" || !/<svg[\s>]/.test(raw.svg)) throw new Error(`package ${raw.id}: its SVG code is missing`);
  if (Object.keys(raw).some((k) => /jpe?g|png|raster|image/i.test(k))) throw new Error(`package ${raw.id}: images are not stored — only the SVG and the EPS`);
  return raw;
}

const snapPackage = (db, id) => {
  const r = db.prepare("SELECT * FROM packages WHERE id = ?").get(id);
  return r === undefined ? null : { id: r.id, kind: r.kind, exportDir: r.export_dir, stem: r.stem, record: JSON.parse(r.record_json), svg: r.svg, epsBase64: r.eps_b64, sheet: undoc(r.sheet_json) };
};

function putPackages(db, journal, { items = [], remove = [] }) {
  const list = items.map(checkPackage);
  const now = new Date().toISOString();
  const put = db.prepare(`INSERT INTO packages (id, kind, export_dir, stem, record_json, svg, eps_b64, sheet_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET kind = excluded.kind, export_dir = excluded.export_dir, stem = excluded.stem, record_json = excluded.record_json,
    svg = excluded.svg, eps_b64 = excluded.eps_b64, sheet_json = excluded.sheet_json, updated_at = excluded.updated_at`);
  const drop = db.prepare("DELETE FROM packages WHERE id = ?");
  return inOneStep(db, () => journal.track("package", [...list.map((p) => p.id), ...strings(remove)], (id) => snapPackage(db, id), () => {
    for (const p of list) put.run(p.id, p.kind === "sheet" ? "sheet" : "icon", text(p.exportDir), text(p.stem, p.id), JSON.stringify(p.record), p.svg, orNull(p.epsBase64), doc(p.sheet), now);
    for (const id of strings(remove)) drop.run(id);
    return list.length;
  }));
}

/** Every package without its files: the record, where it sits, how big its SVG and EPS are. */
function listPackages(db) {
  return db.prepare("SELECT id, kind, export_dir, stem, record_json, length(svg) AS svg_bytes, eps_b64, sheet_json, updated_at FROM packages ORDER BY export_dir, id").all()
    .map((r) => ({ id: r.id, kind: r.kind, exportDir: r.export_dir, stem: r.stem, record: JSON.parse(r.record_json), svgBytes: r.svg_bytes,
      epsBytes: r.eps_b64 === null ? 0 : Buffer.from(r.eps_b64, "base64").length, sheet: undoc(r.sheet_json), updatedAt: r.updated_at }));
}

function packageFiles(db, id) {
  const r = db.prepare("SELECT svg, eps_b64 FROM packages WHERE id = ?").get(typeof id === "string" ? id : "");
  return r === undefined ? null : { svg: r.svg, epsBase64: r.eps_b64 };
}

/** One of the app's own stores kept whole (upload history, site statuses): its storage key and its JSON text. */
function checkDocument(raw) {
  if (raw === null || typeof raw !== "object" || typeof raw.key !== "string" || !/^iconSplitter\.[A-Za-z0-9.]{1,120}$/.test(raw.key)) throw new Error("a document needs one of the app's own store keys");
  if (typeof raw.text !== "string") throw new Error(`document ${raw.key}: its text is missing`);
  try { JSON.parse(raw.text); } catch { throw new Error(`document ${raw.key}: its text is not valid JSON`); }
  return raw;
}

const snapDocument = (db, key) => {
  const r = db.prepare("SELECT key, text FROM documents WHERE key = ?").get(key);
  return r === undefined ? null : { key: r.key, text: r.text };
};

function putDocuments(db, journal, items, remove = []) {
  const list = items.map(checkDocument);
  const now = new Date().toISOString();
  const put = db.prepare("INSERT INTO documents (key, text, updated_at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at");
  const drop = db.prepare("DELETE FROM documents WHERE key = ?");
  return inOneStep(db, () => journal.track("document", [...list.map((d) => d.key), ...strings(remove)], (key) => snapDocument(db, key), () => {
    for (const d of list) put.run(d.key, d.text, now);
    for (const key of strings(remove)) drop.run(key);
    return list.length;
  }));
}

function getDocuments(db, keys) {
  const get = db.prepare("SELECT text FROM documents WHERE key = ?");
  const out = {};
  for (const key of strings(keys)) { const r = get.get(key); if (r !== undefined) out[key] = r.text; }
  return out;
}

/** Puts a journal entry's "before" back through the ordinary writers — so the revert is journaled too (it can be reverted). */
function revertChange(db, journal, seq) {
  const e = journal.entry(seq);
  if (e === null) return { ok: false, reason: "that change is not in the journal (any more)" };
  if (e.kind === "icon") { if (e.before === null) removeIcons(db, journal, [e.id]); else putIcons(db, journal, [e.before]); }
  else if (e.kind === "document") putDocuments(db, journal, e.before === null ? [] : [e.before], e.before === null ? [e.id] : []);
  else if (e.kind === "package") putPackages(db, journal, e.before === null ? { remove: [e.id] } : { items: [e.before] });
  else if (e.kind === "template") putTemplates(db, journal, e.before === null ? { remove: [e.id] } : { items: [e.before] });
  else putArtboards(db, journal, e.before === null ? { remove: [e.id] } : { items: [e.before] });
  return { ok: true, kind: e.kind, id: e.id };
}

const listTemplates = (db) => db.prepare("SELECT id, name, folder, json FROM templates ORDER BY rowid").all()
  .map((r) => ({ id: r.id, name: r.name, folder: r.folder, json: JSON.parse(r.json) }));

const listArtboards = (db) => db.prepare("SELECT id, template_id, name, folder, exported_at, upload_name, json FROM artboards ORDER BY rowid").all()
  .map((r) => ({ id: r.id, templateId: r.template_id, name: r.name, folder: r.folder, exportedAt: r.exported_at, uploadName: r.upload_name, json: JSON.parse(r.json) }));

function status(db, file) {
  const count = (table) => db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;
  return { path: file, schema: LIBRARY_SCHEMA, counts: { icons: count("icons"), templates: count("templates"), artboards: count("artboards"), usage: count("icon_usage"), packages: count("packages") } };
}

/** `{ ok: true, lib }`, or `{ ok: false, reason }` when this Node has no SQLite or the file cannot be opened. */
export async function openLibrary(file) {
  let sqlite;
  try { sqlite = await import("node:sqlite"); } catch { return { ok: false, reason: "this Node.js has no built-in SQLite — update Node.js to version 22.13 or newer" }; }
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    const db = new sqlite.DatabaseSync(file);
    db.exec("PRAGMA journal_mode = WAL");
    db.exec(TABLES);
    db.exec(JOURNAL_TABLE);
    for (const [table, column, type] of ADDED_COLUMNS) {
      if (!db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    }
    db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('schema', ?)").run(String(LIBRARY_SCHEMA));
    const journal = createJournal(db);
    return { ok: true, lib: {
      putDocuments: (items) => putDocuments(db, journal, items), getDocuments: (keys) => getDocuments(db, keys),
      putPackages: (body) => putPackages(db, journal, body), listPackages: () => listPackages(db), packageFiles: (id) => packageFiles(db, id),
      removeIcons: (ids) => removeIcons(db, journal, ids), listChanges: (o) => journal.list(o), revertChange: (seq) => revertChange(db, journal, seq),
      path: file, status: () => status(db, file), close: () => db.close(),
      // the whole database as ONE file: copying the file by hand misses what still sits in its -wal log (2026-12-22)
      backup: (to) => { db.prepare("VACUUM INTO ?").run(to); },
      putIcons: (list) => putIcons(db, journal, list), listIcons: () => listIcons(db), iconSvgs: (ids) => iconSvgs(db, ids), iconDocs: (id) => iconDocs(db, id), iconIndexes: () => iconIndexes(db),
      putTemplates: (body) => putTemplates(db, journal, body), listTemplates: () => listTemplates(db),
      putArtboards: (body) => putArtboards(db, journal, body), listArtboards: () => listArtboards(db),
    } };
  } catch (err) {
    return { ok: false, reason: `the library database could not be opened: ${err instanceof Error ? err.message : "unknown error"}` };
  }
}
