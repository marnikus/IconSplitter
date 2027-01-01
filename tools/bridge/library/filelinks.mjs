// tools/bridge/library/filelinks.mjs — finished files and the icon they were made from (schema 7, 2026-12-26,
// docs/current/sor/library-file-links.md; user: "a database direct link connection with approved declined icons in DB
// table… show me which single artboards was updated or deleted").
//   package_icons  the icons of each package, and which drawing of them (the first 16 letters of its sha256) and version
//                  the files show; '' = its record does not say. A single icon's package has the icon's own id.
//   package_links  the same beside what is known of the icon NOW: 'current' | 'older' (it was redrawn) | 'declined' (it was
//                  taken out, removed_icons) | 'unlinked' (the database never had it) | 'unknown' (no drawing named)
// The app is also told which icons have no finished files yet ('none', 2027-01-01): it makes them by itself.
// The database keeps the table true itself (triggers, as in links.mjs), whatever writes to it.
import { ICON_OF } from "./aliases.mjs";
import { idsOf } from "./memory.mjs";

const DRAWING = (hash) => `CASE WHEN ${hash} LIKE 'sha256:%' THEN substr(${hash}, 8, 16) ELSE '' END`;
const read = (json, path) => `json_extract(${json}, '$.${path}')`;

/** The links of a package's row (`r` = NEW, or the table's name), as rows for the table. A record that names no icons has one line with its own id. */
const LINKS_OF = (r, from = "", where = "") => `
  SELECT ${r}.id, ${ICON_OF(`${r}.id`)}, ${read(`${r}.record_json`, "source.version")}, ${DRAWING(read(`${r}.record_json`, "source.fingerprint"))}, coalesce(${read(`${r}.record_json`, "timestamps.committedAt")}, '')
    ${from} WHERE json_type(${r}.record_json, '$.icons') IS NOT 'object' ${where}`;
const SHEET_LINKS_OF = (r, from) => `
  SELECT ${r}.id, ${ICON_OF("j.key")}, NULL, coalesce(j.value, ''), coalesce(${read(`${r}.record_json`, "timestamps.committedAt")}, '')
    FROM ${from}json_each(${r}.record_json, '$.icons') j WHERE json_type(${r}.record_json, '$.icons') = 'object'`;
const INTO = "INSERT OR IGNORE INTO package_icons (package_id, icon_id, version, drawing, made_at)";

export const FILE_LINK_TABLES = `
CREATE TABLE IF NOT EXISTS package_icons (
  package_id TEXT NOT NULL, icon_id TEXT NOT NULL, version INTEGER, drawing TEXT NOT NULL, made_at TEXT NOT NULL, PRIMARY KEY (package_id, icon_id)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS package_icons_by_icon ON package_icons (icon_id);

CREATE TRIGGER IF NOT EXISTS package_linked AFTER INSERT ON packages BEGIN
  ${INTO} ${LINKS_OF("NEW")}; ${INTO} ${SHEET_LINKS_OF("NEW", "")}; END;
CREATE TRIGGER IF NOT EXISTS package_relinked AFTER UPDATE OF record_json ON packages WHEN OLD.record_json IS NOT NEW.record_json BEGIN
  DELETE FROM package_icons WHERE package_id = NEW.id;
  ${INTO} ${LINKS_OF("NEW")}; ${INTO} ${SHEET_LINKS_OF("NEW", "")}; END;
CREATE TRIGGER IF NOT EXISTS package_unlinked AFTER DELETE ON packages BEGIN DELETE FROM package_icons WHERE package_id = OLD.id; END;

CREATE VIEW IF NOT EXISTS package_links AS
  SELECT l.package_id, l.icon_id, l.version AS made_version, l.drawing AS made_from, l.made_at, i.label AS icon_name, i.version AS version_now, g.label AS gone_name,
    CASE WHEN i.id IS NULL THEN (CASE WHEN g.icon_id IS NULL THEN 'unlinked' ELSE 'declined' END)
      WHEN l.drawing = '' THEN 'unknown' WHEN substr(r.mark, -18, 16) = l.drawing THEN 'current' ELSE 'older' END AS state
  FROM package_icons l LEFT JOIN icons i ON i.id = l.icon_id LEFT JOIN icon_rows r ON r.id = l.icon_id LEFT JOIN removed_icons g ON g.icon_id = l.icon_id;
`;

/** A file from before schema 7: the packages it has are linked. */
export function linkFilesFirst(db, schemaBefore) {
  if (schemaBefore < 7) db.exec(`${INTO} ${LINKS_OF("packages", "FROM packages")}; ${INTO} ${SHEET_LINKS_OF("packages", "packages, ")};`);
}

/** What a sheet is, by its icons: the first of these that one of them is. An icon the database never had says nothing certain of a sheet. */
const WORST = ["declined", "older", "unlinked", "unknown"];

/** `missing`: the names of taken-out icons that are still in its cells: whatever its files show, it waits for others there (leaving.mjs, 2026-12-28). */
function ofSheet(rows, missing) {
  if (missing !== undefined) return { state: "declined", icons: [...new Set([...missing, ...rows.filter((r) => r.state === "declined").map((r) => r.gone_name)])].sort(), waits: true };
  const state = WORST.find((s) => rows.some((r) => r.state === s)) ?? (rows.length === 0 ? "unknown" : "current"); // no rows: an older record, it names no icons
  if (state === "unlinked" || state === "unknown" || state === "current") return { state: state === "current" ? state : "unknown" };
  return { state, icons: rows.filter((r) => r.state === state).map((r) => r.icon_name ?? r.gone_name ?? r.icon_id).sort() };
}

const ofIcon = (r) => ({ state: r.state, made: r.made_from, ...(r.state === "older" ? { versions: [r.made_version, r.version_now] } : {}) });

export function createFileLinks({ db, memory, settings }) {
  const links = db.prepare("SELECT * FROM package_links"), named = db.prepare("SELECT id, kind, stem FROM packages");
  const record = db.prepare("SELECT record_json FROM packages WHERE id = ?"), came = db.prepare("SELECT export_json AS record_json FROM icons WHERE id = ? AND export_json IS NOT NULL");
  const without = db.prepare("SELECT i.id, i.label, i.updated_at FROM icons i WHERE NOT EXISTS (SELECT 1 FROM packages p WHERE p.id = i.id)");
  const waiting = db.prepare(`SELECT DISTINCT c.artboard_id, g.icon_id, g.label FROM removed_icons g CROSS JOIN artboard_cells c ON c.icon_id = g.icon_id WHERE c.cell >= 0`);
  const missing = () => {
    const by = new Map();
    for (const r of waiting.all()) by.set(r.artboard_id, [...(by.get(r.artboard_id) ?? []), r.label]);
    return by;
  };
  const all = () => {
    const by = new Map(), lacks = missing();
    for (const row of links.all()) { const own = by.get(row.package_id); if (own === undefined) by.set(row.package_id, [row]); else own.push(row); }
    return Object.fromEntries(named.all().map((p) => {
      const rows = by.get(p.id) ?? [], own = p.kind === "sheet" ? ofSheet(rows.filter((r) => r.icon_id !== p.id), lacks.get(p.id)) : ofIcon(rows[0]);
      return [p.id, { kind: p.kind, name: p.stem, ...own, at: rows[0]?.made_at ?? "" }];
    }));
  };
  const fileLinks = () => memory.get("file links", all);
  /** The icons that have no finished files of their own. */
  const bare = () => without.all().map((i) => [i.id, { kind: "icon", name: i.label, state: "none", at: i.updated_at }]);
  return {
    /** Package id → what its files are of. */
    fileLinks,
    /** The same without the ones that are as they should be, and how many those are, with the icons that have none. `also`: drawings whose current files are wanted all the same. */
    openLinks({ also = [] } = {}) {
      const known = Object.entries(fileLinks()), wanted = new Set(also);
      return { links: Object.fromEntries([...known.filter(([, k]) => k.state !== "current" || wanted.has(k.made)), ...bare()]), current: known.filter(([, k]) => k.state === "current").length };
    },
    /** id → the whole export record of these packages. */
    packageRecords: (ids) => Object.fromEntries((idsOf(ids) ?? []).flatMap((id) => { const r = record.get(id); return r === undefined ? [] : [[id, settings.whole(JSON.parse(r.record_json))]]; })),
    /** id → the export record an icon without finished files came with (its text and name are in it). */
    cameWith: (ids) => Object.fromEntries((idsOf(ids) ?? []).flatMap((id) => { const r = record.get(id) === undefined ? came.get(id) : undefined; return r === undefined ? [] : [[id, settings.whole(JSON.parse(r.record_json))]]; })),
  };
}
