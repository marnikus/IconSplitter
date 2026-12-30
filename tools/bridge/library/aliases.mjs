// tools/bridge/library/aliases.mjs — one icon, several ids (schema 8, 2026-12-26, docs/current/sor/library-db-sheets.md). An
// icon's id is made from its place under the opened folder: the same icon has another id when the folder above it was opened.
// Sheets, finished files and use that name it so are linked to the ONE icon the database has. `icon_aliases`: other id → icon.
// Another copy of an icon is known by where it was made, and gets its alias by itself (twins.mjs, 2026-12-30).

export const ALIAS_TABLE = `
CREATE TABLE IF NOT EXISTS icon_aliases (alias TEXT PRIMARY KEY, icon_id TEXT NOT NULL) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS icon_aliases_of ON icon_aliases (icon_id);
`;

/** In SQL: the icon an id stands for. */
export const ICON_OF = (id) => `coalesce((SELECT icon_id FROM icon_aliases WHERE alias = ${id}), ${id})`;

const LISTS = ["placedIds", "lockedIds", "countedIds"], MAPS = ["captionTexts", "lost"];
const isMap = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** What names icons by other ids is rewritten here when an alias comes: use, and the icons of finished files. */
const RELINK = `
UPDATE OR REPLACE icon_usage SET icon_id = (SELECT icon_id FROM icon_aliases WHERE alias = icon_usage.icon_id) WHERE icon_id IN (SELECT alias FROM icon_aliases);
INSERT OR IGNORE INTO package_icons (package_id, icon_id, version, drawing, made_at)
  SELECT p.package_id, a.icon_id, p.version, p.drawing, p.made_at FROM package_icons p JOIN icon_aliases a ON a.alias = p.icon_id;
DELETE FROM package_icons WHERE icon_id IN (SELECT alias FROM icon_aliases);
`;

export function createAliases({ db, memory, step }) {
  const all = () => memory.get("icon aliases", () => new Map(db.prepare("SELECT alias, icon_id FROM icon_aliases").all().map((r) => [r.alias, r.icon_id])));
  const put = db.prepare("INSERT INTO icon_aliases (alias, icon_id) VALUES (?, ?) ON CONFLICT (alias) DO UPDATE SET icon_id = excluded.icon_id");
  const own = db.prepare("SELECT 1 FROM icons WHERE id = ?"), iconOf = (id) => all().get(id) ?? id;
  /** A sheet's document with its icons under the database's ids; the same object when it names none by another one. */
  const onSheet = (json) => {
    const known = all(), to = (id) => known.get(id) ?? id;
    if (known.size === 0 || !namesAny(json, known)) return json;
    const out = { ...json, ...(typeof json.heroIconId === "string" ? { heroIconId: to(json.heroIconId) } : {}) };
    for (const k of LISTS) if (Array.isArray(json[k])) out[k] = json[k].map(to);
    for (const k of MAPS) if (isMap(json[k])) out[k] = Object.fromEntries(Object.entries(json[k]).map(([id, v]) => [to(id), v]));
    return out;
  };
  const check = ([alias, id]) => {
    if (typeof id !== "string" || id === "" || alias === "" || own.get(alias) !== undefined) throw new Error(`${alias} is an icon of its own`);
  };
  /** `map`: other id → the database's id. `sheets`: the artboards' writer, so every sheet that names one is saved again (journaled, its use counted anew). Within the step of a caller. */
  const link = (map, sheets) => {
    const pairs = Object.entries(map);
    pairs.forEach(check);
    for (const [alias, id] of pairs) put.run(alias, id);
    db.exec(RELINK);
    memory.forget();
    const items = JSON.parse(String(sheets.list())).artboards.filter((a) => namesAny(a.json, all()));
    if (items.length > 0) sheets.write({ items });
    return { aliases: pairs.length, artboards: items.length };
  };
  return { onSheet, link, iconOf, has: (id) => all().has(id), putAliases: (map, sheets) => step(() => link(map, sheets)) };
}

function namesAny(json, known) {
  if (known.has(json.heroIconId)) return true;
  return LISTS.some((k) => Array.isArray(json[k]) && json[k].some((id) => known.has(id))) || MAPS.some((k) => isMap(json[k]) && Object.keys(json[k]).some((id) => known.has(id)));
}
