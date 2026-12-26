// tools/bridge/library/links.mjs — what belongs to what (schema 6, 2026-12-26, docs/current/sor/library-db-linked.md; user:
// "dynamic linked sheets, so DB has correct designed table with optimized sorting, and the item rows with all versions of
// one icon update the final approved current icon"). `icons` has ONE row per icon, its current approved drawing; an
// artboard names icons, never copies them, so it always shows the current one.
//   artboard_icons  which icon is on which artboard — asked from both sides
//   icon_versions   the drawings an icon had before, newest first (the last 20)
//   removed_icons   icons that were taken out (declined, not approved any more): a sheet that has one is not valid
// The database keeps them true itself (triggers), whatever writes to it. In a trigger the rule for a double row is the one
// of the statement that fired it, not the trigger's own: nothing here may rely on OR REPLACE when icons / artboards are put.

/** An empty cell that remembers the icon it lost: `~empty:gone:<id>` (src/lib/svgBuilder/slots.ts). */
const GONE = "~empty:gone:";
const ON_SHEET = (json, id) => `SELECT DISTINCT iif(value LIKE '${GONE}%', substr(value, ${GONE.length + 1}), value), ${id}
  FROM (SELECT value FROM json_each(${json}, '$.placedIds') UNION ALL SELECT json_extract(${json}, '$.heroIconId'))
  WHERE typeof(value) = 'text' AND value <> '' AND (value NOT LIKE '~empty:%' OR value LIKE '${GONE}_%')`;

export const LINK_TABLES = `
CREATE TABLE IF NOT EXISTS artboard_icons (icon_id TEXT NOT NULL, artboard_id TEXT NOT NULL, PRIMARY KEY (icon_id, artboard_id)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS artboard_icons_by_artboard ON artboard_icons (artboard_id);
CREATE TABLE IF NOT EXISTS icon_versions (
  seq INTEGER PRIMARY KEY, icon_id TEXT NOT NULL, version INTEGER NOT NULL, saved_at TEXT NOT NULL, fingerprint TEXT NOT NULL, svg TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS icon_versions_of ON icon_versions (icon_id, seq);
CREATE TABLE IF NOT EXISTS removed_icons (icon_id TEXT PRIMARY KEY, label TEXT NOT NULL, at TEXT NOT NULL) WITHOUT ROWID;

CREATE TRIGGER IF NOT EXISTS artboard_added AFTER INSERT ON artboards BEGIN
  INSERT OR IGNORE INTO artboard_icons (icon_id, artboard_id) ${ON_SHEET("NEW.json", "NEW.id")}; END;
CREATE TRIGGER IF NOT EXISTS artboard_changed AFTER UPDATE OF json ON artboards
  WHEN json_extract(OLD.json, '$.placedIds', '$.heroIconId') IS NOT json_extract(NEW.json, '$.placedIds', '$.heroIconId') BEGIN
  DELETE FROM artboard_icons WHERE artboard_id = NEW.id;
  INSERT OR IGNORE INTO artboard_icons (icon_id, artboard_id) ${ON_SHEET("NEW.json", "NEW.id")}; END;
CREATE TRIGGER IF NOT EXISTS artboard_removed AFTER DELETE ON artboards BEGIN DELETE FROM artboard_icons WHERE artboard_id = OLD.id; END;

CREATE TRIGGER IF NOT EXISTS icon_redrawn AFTER UPDATE OF svg ON icons WHEN OLD.svg IS NOT NEW.svg BEGIN
  INSERT INTO icon_versions (icon_id, version, saved_at, fingerprint, svg) VALUES (OLD.id, OLD.version, OLD.updated_at, OLD.fingerprint, OLD.svg);
  DELETE FROM icon_versions WHERE icon_id = OLD.id AND seq NOT IN (SELECT seq FROM icon_versions WHERE icon_id = OLD.id ORDER BY seq DESC LIMIT 20); END;
CREATE TRIGGER IF NOT EXISTS icon_removed AFTER DELETE ON icons BEGIN
  INSERT OR REPLACE INTO removed_icons (icon_id, label, at) VALUES (OLD.id, OLD.label, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')); END;
CREATE TRIGGER IF NOT EXISTS icon_back AFTER INSERT ON icons BEGIN DELETE FROM removed_icons WHERE icon_id = NEW.id; END;
`;

/** A file from before schema 6: its artboards are linked, and the icons its journal saw leave are known as removed. */
const FIRST_LINKS = `
INSERT OR IGNORE INTO artboard_icons (icon_id, artboard_id)
  SELECT j.value, a.id FROM artboards a, json_each(a.json, '$.placedIds') j WHERE typeof(j.value) = 'text' AND j.value <> '' AND j.value NOT LIKE '~empty:%';
INSERT OR IGNORE INTO artboard_icons (icon_id, artboard_id)
  SELECT json_extract(json, '$.heroIconId'), id FROM artboards WHERE typeof(json_extract(json, '$.heroIconId')) = 'text' AND json_extract(json, '$.heroIconId') <> '';
INSERT OR IGNORE INTO removed_icons (icon_id, label, at)
  SELECT id, coalesce(json_extract(before_json, '$.label'), id), at FROM changes
  WHERE kind = 'icon' AND after_json IS NULL AND id NOT IN (SELECT id FROM icons) ORDER BY seq DESC;
`;

export function linkFirst(db, schemaBefore) {
  if (schemaBefore < 6) db.exec(FIRST_LINKS);
}

export function createLinks(db) {
  const removed = db.prepare("SELECT icon_id, label FROM removed_icons");
  const onSheets = db.prepare("SELECT icon_id, label FROM removed_icons WHERE icon_id IN (SELECT icon_id FROM artboard_icons)");
  const versions = db.prepare("SELECT version, saved_at, fingerprint, svg FROM icon_versions WHERE icon_id = ? ORDER BY seq DESC");
  const sheetsOf = db.prepare("SELECT artboard_id FROM artboard_icons WHERE icon_id = ? ORDER BY artboard_id");
  const named = (rows) => Object.fromEntries(rows.map((r) => [r.icon_id, r.label]));
  return {
    /** id → label of the icons that were taken out. */
    removedIcons: () => named(removed.all()),
    /** The same, only those an artboard still has. */
    removedOnSheets: () => named(onSheets.all()),
    /** The drawings an icon had before its current one, newest first. */
    iconVersions: (id) => versions.all(String(id)).map((r) => ({ version: r.version, savedAt: r.saved_at, fingerprint: r.fingerprint, svg: r.svg })),
    artboardsWith: (id) => sheetsOf.all(String(id)).map((r) => r.artboard_id),
  };
}
