// tools/bridge/library/twins.mjs — one icon that came twice (2026-12-30, docs/current/sor/library-db-twins.md; user: "I have
// duplicates now in DB, can you remove them? find all of them"). An icon's id is made from its place under the opened folder,
// so a copy of that folder inside another one gave the same icon a second id, and the database a second row. What tells an
// icon is where it was MADE: the app's dated folder in its path (`2026-11/2026-11-09/…/split_01`), its name and its style.
//   createPlaces  which icon was made where: a copy that comes later is known as that icon (aliases.mjs), no second row
//   createTwins   the rows that are there twice: found, and made one. The one with finished files stays, for badges and upload
//                 history hang on its id; then the one whose base icon and styles have more. It gets the newer drawing, and
//                 every version, picture, sheet and use of the other; the other's id stands for it from then on.
import { filesOfPair } from "./iconfiles.mjs";
import { undoc } from "./values.mjs";

const DATED = /(?:^|\/)(\d{4}-\d\d\/\d{4}-\d\d-\d\d\/.+)\/[^/]+$/;

/** Where an icon was made; null = it does not say, then it is nobody's twin. */
function placeKey(sourcePath, style, base, suffix) {
  const dir = DATED.exec(String(sourcePath ?? "").replaceAll("\\", "/"))?.[1];
  return dir === undefined || typeof base !== "string" || base === "" ? null : [dir, base, suffix ?? "", style ?? ""].join("\n");
}

/** Every icon by the line its list has of it (`icon_rows`): the icon's own row is ~100 KB. */
const LINE = "json(r.json || '}')";
const MADE_AT = `r.id, r.place, json_extract(${LINE}, '$.style') style, json_extract(${LINE}, '$.asset.base') base, json_extract(${LINE}, '$.asset.suffix') suffix`;

/** `ctx`: db and memory. */
export function createPlaces({ db, memory }) {
  const lines = db.prepare(`SELECT ${MADE_AT} FROM icon_rows r`), there = db.prepare("SELECT 1 FROM icons WHERE id = ?");
  const has = (id) => id !== undefined && there.get(id) !== undefined;
  const all = () => memory.get("icon places", () => new Map(lines.all().map((r) => [placeKey(r.place, r.style, r.base, r.suffix), r.id])));
  return {
    /** A new icon was written (`r`: its row). One that left stays in the map: whoever finds it there looks whether it is an icon still. */
    came(r) {
      const asset = undoc(r.asset_json);
      memory.peek("icon places")?.set(placeKey(r.source_path, r.style, asset?.base, asset?.suffix), r.id);
    },
    /** Of icons about to be saved, those that are another copy of one the database has, or of one before it in the list: id → that icon. `known(id)`: it stands for another one already. */
    copiesIn(list, known) {
      const at = all(), here = new Map(), out = {};
      for (const i of list) {
        const key = placeKey(i?.sourcePath, i?.style, i?.asset?.base, i?.asset?.suffix);
        if (key === null || typeof i.id !== "string" || known(i.id) || has(i.id)) continue;
        const other = has(at.get(key)) ? at.get(key) : here.get(key);
        if (other === undefined) here.set(key, i.id); else if (other !== i.id) out[i.id] = other;
      }
      return out;
    },
  };
}

const FACTS = `SELECT ${MADE_AT}, r.at, substr(r.mark, -18, 16) drawing, EXISTS (SELECT 1 FROM packages p WHERE p.id = r.id) files,
  (SELECT count(DISTINCT artboard_id) FROM artboard_cells c WHERE c.icon_id = r.id) sheets FROM icon_rows r ORDER BY r.id`;
const familyOf = (id) => id.split("~")[0];

/** What a base icon and its styles have together: they stay together. */
function families(rows) {
  const by = new Map();
  for (const r of rows) {
    const f = by.get(familyOf(r.id)) ?? { files: 0, icons: 0, sheets: 0 };
    by.set(familyOf(r.id), { files: f.files + r.files, icons: f.icons + 1, sheets: f.sheets + r.sheets });
  }
  return by;
}

/** The one that stays first. */
function ranked(group, by) {
  const rank = (r) => { const f = by.get(familyOf(r.id)); return [r.files, f.files, f.icons, f.sheets]; };
  return [...group].sort((a, b) => { const x = rank(a), y = rank(b), i = x.findIndex((n, k) => n !== y[k]); return i < 0 ? (a.id < b.id ? -1 : 1) : y[i] - x[i]; });
}

/** Saved within this time = one import: then the version's number says which is newer, else the time. */
const ONE_IMPORT_MS = 10 * 60_000;
function isNewer(b, a) {
  const later = Date.parse(b.updated_at) - Date.parse(a.updated_at);
  return b.svg !== a.svg && (Math.abs(later) < ONE_IMPORT_MS ? b.version > a.version : later > 0);
}

/** Every drawing of an icon but those taken out, the database's own of a number last. */
const DRAWINGS = `SELECT version, path, svg, size, mtime FROM icon_drawings d WHERE icon_id = ?1 AND NOT EXISTS (SELECT 1 FROM icon_parts_out o WHERE o.icon_id = ?1 AND o.kind = 'svg' AND o.name = CAST(d.version AS TEXT))
  UNION ALL SELECT version, '', svg, length(CAST(svg AS BLOB)), 0 FROM (SELECT version, svg FROM icon_versions WHERE icon_id = ?1 ORDER BY seq)
  UNION ALL SELECT version, source_path, svg, length(CAST(svg AS BLOB)), 0 FROM icons WHERE id = ?1`;

function statementsOf(db) {
  return {
    facts: db.prepare(FACTS), drawings: db.prepare(DRAWINGS),
    numbers: db.prepare("SELECT version FROM icon_drawings WHERE icon_id = ?1 UNION SELECT version FROM icon_versions WHERE icon_id = ?1 UNION SELECT version FROM icons WHERE id = ?1"),
    putDrawing: db.prepare("INSERT INTO icon_drawings (icon_id, version, path, svg, size, mtime, imported_at) VALUES (?, ?, ?, ?, ?, ?, ?)"),
    pictures: db.prepare("SELECT * FROM icon_pictures WHERE icon_id = ?"),
    putPicture: db.prepare("INSERT OR REPLACE INTO icon_pictures (icon_id, path, sha, size, mtime, imported_at) VALUES (?, ?, ?, ?, ?, ?)"),
    clear: ["icon_drawings", "icon_versions", "icon_pictures", "icon_parts_out", "removed_icons"].map((table) => db.prepare(`DELETE FROM ${table} WHERE icon_id = ?`)),
    followed: db.prepare("UPDATE icon_aliases SET icon_id = ? WHERE icon_id = ?"),
  };
}

/** The drawings `keep` does not have, each under its number — or the next free one, when `keep` has another drawing of that number. */
function takeDrawings(s, keep, gone) {
  const recorded = undoc(keep.pair_json)?.versions, numbers = new Set([...s.numbers.all(keep.id), ...(Array.isArray(recorded) ? recorded : [])].map((v) => v?.version).filter(Number.isInteger));
  const known = new Set(s.drawings.all(keep.id).map((d) => d.svg)), had = new Set(s.numbers.all(keep.id).map((r) => r.version));
  for (const d of new Map(s.drawings.all(gone).map((one) => [one.version, one])).values()) {
    if (known.has(d.svg)) continue;
    const version = had.has(d.version) ? Math.max(...numbers) + 1 : d.version;
    s.putDrawing.run(keep.id, version, d.path, d.svg, d.size, d.mtime, new Date().toISOString());
    numbers.add(version); had.add(version); known.add(d.svg);
  }
}

/** The pictures the other's record names; `all`: `keep` has that record now. Else only those it has under no path. */
function takePictures(s, keep, gone, all) {
  const had = new Set(s.pictures.all(keep).map((p) => p.sha)), named = new Set(filesOfPair(undoc(gone.pair_json), null).pictures);
  for (const p of s.pictures.all(gone.id)) if (named.has(p.path) && (all || !had.has(p.sha))) s.putPicture.run(keep, p.path, p.sha, p.size, p.mtime, p.imported_at);
}

/** `ctx`: db, journal, step, aliases (db.mjs), icons (icons.mjs) and the artboards' writer. */
export function createTwins({ db, journal, step, aliases, icons, artboards }) {
  const s = statementsOf(db);
  const groups = () => {
    const rows = s.facts.all(), by = families(rows), at = new Map();
    for (const r of rows) { const key = placeKey(r.place, r.style, r.base, r.suffix); if (key !== null) at.set(key, [...(at.get(key) ?? []), r]); }
    return [...at.values()].filter((g) => g.length > 1).map((g) => ranked(g, by));
  };
  const find = () => {
    const twins = [], left = [];
    for (const [keep, ...others] of groups()) for (const r of others) {
      if (r.files === 1) left.push({ keep: keep.id, gone: r.id, reason: "both have finished files" });
      else twins.push({ keep: keep.id, gone: r.id, same: r.drawing === keep.drawing, sheets: r.sheets });
    }
    return { twins, left };
  };
  /** Answers whether the one that stays has the other's drawing now. */
  const mergeOne = ({ keep, gone }) => {
    const a = icons.rowOf(keep), b = icons.rowOf(gone), newer = isNewer(b, a);
    if (newer) icons.takeOver(a, b);
    else if (a.index_json === null && b.index_json !== null) icons.indexOne({ id: keep, index: undoc(b.index_json) });
    takeDrawings(s, icons.rowOf(keep), gone);
    takePictures(s, keep, b, newer);
    icons.dropTwin(gone);
    for (const clear of s.clear) clear.run(gone);
    s.followed.run(keep, gone);
    return newer;
  };
  return {
    /** The icons that are there twice: which stays, which goes, whether both show the same drawing, on how many sheets the one that goes is. */
    listTwins: find,
    /** Makes them one, all in one step. A backup is the way back: the history has one line of it, and one per changed sheet and drawing. */
    mergeTwins: () => step(() => {
      const { twins, left } = find();
      if (twins.length === 0) return { merged: 0, redrawn: 0, artboards: 0, left };
      const redrawn = twins.filter(mergeOne).length;
      const linked = aliases.link(Object.fromEntries(twins.map((t) => [t.gone, t.keep])), artboards);
      journal.add("icon-twins", "twins", { before: null, name: `${twins.length} icons that were there twice are one each now` });
      return { merged: twins.length, redrawn, artboards: linked.artboards, left };
    }),
  };
}
