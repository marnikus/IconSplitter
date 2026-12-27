// tools/bridge/library/cells.mjs — a sheet's own data as rows and columns (schema 8, 2026-12-26, docs/current/sor/library-db-sheets.md;
// user: "the DB design should be optimal for all information stored according to entities, metadata and sheet entities with
// their own metadata, and counting of icon usage"). The sheet's document stays the one truth; from it come, kept true by the
// database itself:
//   artboard_cells     which icon is in which cell (from 0; -1 = the banner's icon) — an empty cell has no row
//   artboards.title …  its words and metadata, columns read out of the document
// and, asked when needed: `icon_counts` (how often an icon is used), `artboard_overview` (a line per sheet), `item_badges` and
// `item_uploads` (the stocks a sheet or an icon went to, out of the app's own stores).

/** An icon's id, not an empty cell's placeholder. */
export const REAL_ICON = (v) => `typeof(${v}) = 'text' AND ${v} <> '' AND ${v} NOT LIKE '~empty:%'`;
/** The cells of a row (`r` = NEW, or the table's name). */
const CELLS_OF = (r, from = "") => `INSERT OR IGNORE INTO artboard_cells (artboard_id, cell, icon_id)
  SELECT ${r}.id, j.key, j.value FROM ${from}json_each(${r}.json, '$.placedIds') j WHERE ${REAL_ICON("j.value")};
  INSERT OR IGNORE INTO artboard_cells (artboard_id, cell, icon_id)
  SELECT ${r}.id, -1, json_extract(${r}.json, '$.heroIconId') ${from === "" ? "" : `FROM ${r}`} WHERE ${REAL_ICON(`json_extract(${r}.json, '$.heroIconId')`)};`;

export const CELL_TABLES = `
CREATE TABLE IF NOT EXISTS artboard_cells (artboard_id TEXT NOT NULL, cell INTEGER NOT NULL, icon_id TEXT NOT NULL, PRIMARY KEY (artboard_id, cell)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS artboard_cells_by_icon ON artboard_cells (icon_id, artboard_id);

CREATE TRIGGER IF NOT EXISTS artboard_added AFTER INSERT ON artboards BEGIN ${CELLS_OF("NEW")} END;
CREATE TRIGGER IF NOT EXISTS artboard_changed AFTER UPDATE OF json ON artboards
  WHEN json_extract(OLD.json, '$.placedIds', '$.heroIconId') IS NOT json_extract(NEW.json, '$.placedIds', '$.heroIconId') BEGIN
  DELETE FROM artboard_cells WHERE artboard_id = NEW.id; ${CELLS_OF("NEW")} END;
CREATE TRIGGER IF NOT EXISTS artboard_removed AFTER DELETE ON artboards BEGIN DELETE FROM artboard_cells WHERE artboard_id = OLD.id; END;
`;

const FROM_DOCUMENT = { title: "title", subtitle: "subtitle", hero_icon_id: "heroIconId", created_at: "created",
  meta_title: "metadata.title", meta_description: "metadata.description", meta_tags: "metadata.tags", meta_state: "metadata.state" };
/** Read out of the document when asked, stored nowhere: they cannot say anything else than it. */
export const SHEET_COLUMNS = Object.entries(FROM_DOCUMENT).map(([name, at]) => ["artboards", name, `TEXT GENERATED ALWAYS AS (json_extract(json, '$.${at}')) VIRTUAL`]);

const STORE = (key) => `(SELECT CASE WHEN json_valid(text) THEN text ELSE '{}' END AS json FROM documents WHERE key = '${key}')`;
const HOLES = "json_array_length(a.json, '$.placedIds') - (SELECT count(*) FROM artboard_cells c WHERE c.artboard_id = a.id AND c.cell >= 0)";

export const SHEET_VIEWS = `
CREATE VIEW IF NOT EXISTS artboard_icons AS SELECT DISTINCT icon_id, artboard_id FROM artboard_cells;
CREATE VIEW IF NOT EXISTS icon_counts AS SELECT i.id AS icon_id, i.label,
  (SELECT count(DISTINCT artboard_id) FROM artboard_cells WHERE icon_id = i.id) AS sheets,
  (SELECT count(*) FROM icon_usage WHERE icon_id = i.id) AS exported_sheets,
  (SELECT count(*) FROM package_icons l JOIN packages p ON p.id = l.package_id WHERE l.icon_id = i.id AND p.kind = 'sheet') AS finished_sheets
  FROM icons i;
CREATE VIEW IF NOT EXISTS item_badges AS SELECT s.key AS item_id, b.value AS stock
  FROM ${STORE("iconSplitter.upload.rowBadges.v1")} d, json_each(d.json, '$.assigned') s, json_each(s.value) b;
CREATE VIEW IF NOT EXISTS item_uploads AS SELECT i.key AS item_id, u.key AS stock, json_extract(u.value, '$.status') AS status, json_extract(u.value, '$.uploadedAt') AS uploaded_at
  FROM ${STORE("iconSplitter.stockUpload.history.v1")} d, json_each(d.json, '$.history') i, json_each(i.value) u;
CREATE VIEW IF NOT EXISTS artboard_overview AS SELECT a.id, a.name, a.title, a.subtitle, t.name AS template, a.created_at, a.exported_at, a.upload_name, a.meta_title, a.meta_state,
  (SELECT count(*) FROM artboard_cells c WHERE c.artboard_id = a.id AND c.cell >= 0) AS icons,
  ${HOLES} + (SELECT count(*) FROM artboard_cells c WHERE c.artboard_id = a.id AND c.cell >= 0 AND c.icon_id NOT IN (SELECT id FROM icons)) AS missing,
  EXISTS (SELECT 1 FROM packages p WHERE p.id = a.id) AS finished
  FROM artboards a LEFT JOIN templates t ON t.id = a.template_id;
`;

/** Before the tables are made: a file from before schema 8 loses what is made anew — the table (icon, artboard) and the triggers that knew no cells and no aliases. */
export function clearOldLinks(db, schemaBefore) {
  if (schemaBefore === 0 || schemaBefore >= 8) return;
  for (const name of ["artboard_added", "artboard_changed", "artboard_removed", "package_linked", "package_relinked"]) db.exec(`DROP TRIGGER IF EXISTS ${name}`);
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'artboard_icons'").get() !== undefined) db.exec("DROP TABLE artboard_icons");
}

/** A file from before schema 8: the cells of the sheets it has. */
export function fillCellsFirst(db, schemaBefore) {
  if (schemaBefore < 8) db.exec(CELLS_OF("artboards", "artboards, "));
}
