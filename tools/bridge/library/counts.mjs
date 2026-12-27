// tools/bridge/library/counts.mjs — how many icons a sheet has, kept as a column (schema 9, 2026-12-27,
// docs/current/sor/library-db-sheets.md; user: "wish keep this number in DB tables so I can sort in filters by this").
//   artboards.icon_count  the icons in its cells (not the banner's); the database makes it out of the document with every save
//   packages.icon_count   what the finished files show: a sheet's sheet.json, 1 for a single icon, NULL = a sheet without that
//                         file. Written with the save itself: a trigger would write the row with its whole SVG and EPS twice.
import { REAL_ICON } from "./cells.mjs";

const PLACED = "'$.placedIds'";
/** The icons in the cells of a row (`r` = NEW, or the table's name). */
const IN_CELLS = (r) => `(SELECT count(*) FROM json_each(${r}.json, ${PLACED}) j WHERE ${REAL_ICON("j.value")})`;

/** DEFAULT 1: the single icons of an older file need not be written again. */
export const COUNT_COLUMNS = [["artboards", "icon_count", "INTEGER NOT NULL DEFAULT 0"], ["packages", "icon_count", "INTEGER DEFAULT 1"]];

/** Made after the columns are there. */
export const COUNT_TRIGGERS = `
CREATE INDEX IF NOT EXISTS artboards_by_count ON artboards (icon_count);
CREATE INDEX IF NOT EXISTS packages_by_count ON packages (kind, icon_count);
CREATE TRIGGER IF NOT EXISTS artboard_count_added AFTER INSERT ON artboards BEGIN UPDATE artboards SET icon_count = ${IN_CELLS("NEW")} WHERE id = NEW.id; END;
CREATE TRIGGER IF NOT EXISTS artboard_count_changed AFTER UPDATE OF json ON artboards WHEN json_extract(OLD.json, ${PLACED}) IS NOT json_extract(NEW.json, ${PLACED})
  BEGIN UPDATE artboards SET icon_count = ${IN_CELLS("NEW")} WHERE id = NEW.id; END;
`;

/** A file from before schema 9: the numbers of what it has. */
export function countFirst(db, schemaBefore) {
  if (schemaBefore >= 9) return;
  db.exec(`UPDATE artboards SET icon_count = ${IN_CELLS("artboards")};
    UPDATE packages SET icon_count = CASE WHEN json_type(sheet_json, '$.icons') = 'array' THEN (SELECT count(*) FROM json_each(packages.sheet_json, '$.icons') j WHERE j.type <> 'null') END WHERE kind = 'sheet';`);
}

/** The number of a package as it is saved: `sheet` is its sheet.json. */
export const packageIcons = (kind, sheet) => (kind !== "sheet" ? 1 : Array.isArray(sheet?.icons) ? sheet.icons.filter((i) => i !== null && i !== undefined).length : null);
