// tools/bridge/library/links.mjs — what belongs to what (schema 6, 2026-12-26, docs/current/sor/library-db-linked.md; user:
// "dynamic linked sheets, so DB has correct designed table with optimized sorting, and the item rows with all versions of
// one icon update the final approved current icon"). `icons` has ONE row per icon, its current approved drawing; an
// artboard names icons, never copies them, so it always shows the current one.
// (which icon is on which artboard, cell by cell: cells.mjs)
//   icon_versions   the drawings an icon had before, newest first (the last 20)
//   removed_icons   icons that were taken out (declined, not approved any more): a sheet that has one is not valid
// The database keeps them true itself (triggers), whatever writes to it. In a trigger the rule for a double row is the one
// of the statement that fired it, not the trigger's own: nothing here may rely on OR REPLACE when icons / artboards are put.

import { ICON_OF } from "./aliases.mjs";
import { idsOf } from "./memory.mjs";

export const LINK_TABLES = `
CREATE TABLE IF NOT EXISTS icon_versions (
  seq INTEGER PRIMARY KEY, icon_id TEXT NOT NULL, version INTEGER NOT NULL, saved_at TEXT NOT NULL, fingerprint TEXT NOT NULL, svg TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS icon_versions_of ON icon_versions (icon_id, seq);
CREATE TABLE IF NOT EXISTS removed_icons (icon_id TEXT PRIMARY KEY, label TEXT NOT NULL, at TEXT NOT NULL) WITHOUT ROWID;

CREATE TRIGGER IF NOT EXISTS icon_redrawn AFTER UPDATE OF svg ON icons WHEN OLD.svg IS NOT NEW.svg BEGIN
  INSERT INTO icon_versions (icon_id, version, saved_at, fingerprint, svg) VALUES (OLD.id, OLD.version, OLD.updated_at, OLD.fingerprint, OLD.svg);
  DELETE FROM icon_versions WHERE icon_id = OLD.id AND seq NOT IN (SELECT seq FROM icon_versions WHERE icon_id = OLD.id ORDER BY seq DESC LIMIT 20); END;
CREATE TRIGGER IF NOT EXISTS icon_removed AFTER DELETE ON icons BEGIN
  INSERT OR REPLACE INTO removed_icons (icon_id, label, at) VALUES (OLD.id, OLD.label, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')); END;
CREATE TRIGGER IF NOT EXISTS icon_back AFTER INSERT ON icons BEGIN DELETE FROM removed_icons WHERE icon_id = NEW.id; END;
`;

/** A file from before schema 6: the icons its journal saw leave are known as removed. */
const FIRST_LINKS = `
INSERT OR IGNORE INTO removed_icons (icon_id, label, at)
  SELECT id, coalesce(json_extract(before_json, '$.label'), id), at FROM changes
  WHERE kind = 'icon' AND after_json IS NULL AND id NOT IN (SELECT id FROM icons) ORDER BY seq DESC;
`;

export function linkFirst(db, schemaBefore) {
  if (schemaBefore < 6) db.exec(FIRST_LINKS);
}

export function createLinks(db) {
  const removed = db.prepare("SELECT icon_id, label FROM removed_icons");
  const onSheets = db.prepare("SELECT icon_id, label FROM removed_icons WHERE icon_id IN (SELECT icon_id FROM artboard_cells)");
  const versions = db.prepare("SELECT version, saved_at, fingerprint, svg FROM icon_versions WHERE icon_id = ? ORDER BY seq DESC");
  const sheetsOf = db.prepare("SELECT DISTINCT artboard_id FROM artboard_cells WHERE icon_id = ? ORDER BY artboard_id");
  const named = (rows) => Object.fromEntries(rows.map((r) => [r.icon_id, r.label]));
  // an id that stands for another icon (aliases.mjs) answers for it; the id is given twice
  const takenOut = db.prepare(`SELECT at, declined FROM removed_icons WHERE icon_id = ${ICON_OF("?")}`);
  return {
    /** id → label of the icons that were taken out. */
    removedIcons: () => named(removed.all()),
    /** Which of these icons were taken out: id → when, and whether the user declined it (2026-12-30, src/library/approvalretry.ts). */
    iconsTakenOut: (ids) => Object.fromEntries((idsOf(ids) ?? []).flatMap((id) => {
      const r = takenOut.get(id, id);
      return r === undefined ? [] : [[id, { at: r.at, declined: r.declined === 1 }]];
    })),
    /** The same, only those an artboard still has. */
    removedOnSheets: () => named(onSheets.all()),
    /** The drawings an icon had before its current one, newest first. */
    iconVersions: (id) => versions.all(String(id)).map((r) => ({ version: r.version, savedAt: r.saved_at, fingerprint: r.fingerprint, svg: r.svg })),
    artboardsWith: (id) => sheetsOf.all(String(id)).map((r) => r.artboard_id),
  };
}
