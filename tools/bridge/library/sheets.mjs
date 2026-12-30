// tools/bridge/library/sheets.mjs — the sheet templates and artboards of the library database (out of db.mjs 2026-12-26,
// docs/current/sor/library-db.md). Each keeps its whole document as JSON. An artboard's icons count as used once it is
// exported (`icon_usage`), rewritten with every save that changes them.
import { answer, idsOf, q } from "./memory.mjs";
import { orNull, text } from "./values.mjs";

export const SHEET_TABLES = `
CREATE TABLE IF NOT EXISTS templates (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, folder TEXT, json TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS artboards (
  id TEXT PRIMARY KEY, template_id TEXT NOT NULL, name TEXT NOT NULL, folder TEXT, exported_at TEXT, upload_name TEXT,
  json TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS artboards_by_template ON artboards (template_id);
`;

function checkItem(raw, what) {
  if (raw === null || typeof raw !== "object" || typeof raw.id !== "string" || raw.id === "") throw new Error(`${what} needs an id`);
  if (raw.json === null || typeof raw.json !== "object") throw new Error(`${what} ${raw.id}: its document is missing`);
  return raw;
}

const TEMPLATE = {
  kind: "template", what: "a template", table: "templates", columns: ["id", "name", "folder", "json", "updated_at"],
  row: (t, now) => ({ id: t.id, name: text(t.name, t.id), folder: orNull(t.folder), json: JSON.stringify(t.json), updated_at: now }),
  text: (r) => `{"id":${q(r.id)},"name":${q(r.name)},"folder":${q(r.folder)},"json":${r.json}}`,
};
const ARTBOARD = {
  kind: "artboard", what: "an artboard", table: "artboards", columns: ["id", "template_id", "name", "folder", "exported_at", "upload_name", "json", "updated_at"],
  row: (a, now) => ({ id: a.id, template_id: text(a.templateId), name: text(a.name, a.id), folder: orNull(a.folder), exported_at: orNull(a.exportedAt),
    upload_name: orNull(a.uploadName), json: JSON.stringify(a.json), updated_at: now }),
  text: (r) => `{"id":${q(r.id)},"templateId":${q(r.template_id)},"name":${q(r.name)},"folder":${q(r.folder)},"exportedAt":${q(r.exported_at)},"uploadName":${q(r.upload_name)},"json":${r.json}}`,
};

/** The real icons an EXPORTED artboard counted (its `countedIds`, else what is placed); none before its first export. */
function usedIconsOf(exportedAt, doc) {
  if (exportedAt === null) return [];
  const ids = Array.isArray(doc.countedIds) && doc.countedIds.length > 0 ? doc.countedIds : doc.placedIds;
  return [...new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === "string" && id !== "" && !id.startsWith("~empty:")))];
}

/** One of the two lists: saved item by item, listed as one ready text. `linked(item)`: the item as it is saved; `after(item, row, old)`: what follows a saved one. */
function createList({ db, memory, journal, step }, shape, { linked = (item) => item, after = () => {} } = {}) {
  const set = shape.columns.slice(1).map((c) => `${c} = excluded.${c}`).join(", ");
  const get = db.prepare(`SELECT ${shape.columns.join(", ")} FROM ${shape.table} WHERE id = ?`), drop = db.prepare(`DELETE FROM ${shape.table} WHERE id = ?`);
  const put = db.prepare(`INSERT INTO ${shape.table} (${shape.columns.join(", ")}) VALUES (${shape.columns.map((c) => `$${c}`).join(", ")}) ON CONFLICT (id) DO UPDATE SET ${set}`);
  const all = db.prepare(`SELECT ${shape.columns.slice(0, -1).join(", ")} FROM ${shape.table} ORDER BY rowid`);
  const putOne = ({ item, row }) => {
    const old = get.get(row.id);
    if (old !== undefined && shape.columns.every((c) => old[c] === row[c] || c === "updated_at")) return;
    put.run(row);
    after(item, row, old);
    journal.add(shape.kind, row.id, { before: old === undefined ? null : shape.text(old), name: row.name });
  };
  const changed = () => memory.drop(`${shape.kind} list`, "file links"); // the links know which sheets wait for an icon
  const removeOne = (id, cause = null) => {
    const old = get.get(id);
    if (old === undefined) return;
    drop.run(id);
    journal.add(shape.kind, id, { before: shape.text(old), name: null, cause });
    changed();
  };
  /** Within the step of a caller. */
  const write = ({ items = [], remove = [] }) => {
    const now = new Date().toISOString();
    for (const item of items.map((t) => linked(checkItem(t, shape.what)))) putOne({ item, row: shape.row(item, now) });
    for (const id of idsOf(remove) ?? []) removeOne(id);
    changed();
    return items.length;
  };
  return {
    /** One of them, within the step of a caller that takes out more (leaving.mjs). */
    removeOne,
    write,
    /** `more`: further members of the answer, as text. */
    list: (more = () => "") => memory.get(`${shape.kind} list`, () => answer(shape.table, "list", all.all().map(shape.text), more())),
    put: (o) => step(() => write(o)),
  };
}

/** `usageChanged(iconIds)`: these icons are used by other artboards than before. */
export function createSheets(ctx, usageChanged) {
  const { db } = ctx;
  const unuse = db.prepare("DELETE FROM icon_usage WHERE artboard_id = ?"), use = db.prepare("INSERT OR REPLACE INTO icon_usage (icon_id, artboard_id, at) VALUES (?, ?, ?)");
  const using = db.prepare("SELECT icon_id FROM icon_usage WHERE artboard_id = ? ORDER BY icon_id");
  const countUse = (item, row, old) => {
    const now = usedIconsOf(row.exported_at, item.json), had = using.all(row.id).map((u) => u.icon_id);
    if (old?.exported_at === row.exported_at && q([...now].sort()) === q([...had].sort())) return;
    unuse.run(row.id);
    for (const id of now) use.run(id, row.id, row.exported_at);
    usageChanged([...had, ...now]);
  };
  const linked = (item) => ({ ...item, json: ctx.aliases.onSheet(item.json) }); // its icons by the database's ids (aliases.mjs)
  return { templates: createList(ctx, TEMPLATE), artboards: createList(ctx, ARTBOARD, { linked, after: countUse }) };
}
