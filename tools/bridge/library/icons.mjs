// tools/bridge/library/icons.mjs — the approved icons of the library database (out of db.mjs 2026-12-26,
// docs/current/sor/library-db.md, library-db-speed.md). `icons` has the whole icon. `icon_rows` has what lists need of it,
// ready to be sent: an icon's row in `icons` is ~40 KB, the line of it in a list ~2 KB. A file that has rows without
// their line, or an older one (another helper wrote it), gets them when it is opened (`catchUp`).
import { createHash } from "node:crypto";
import { answer, byPlace, idsOf, q } from "./memory.mjs";
import { doc, text, undoc } from "./values.mjs";

export const ICON_TABLES = `
CREATE TABLE IF NOT EXISTS icons (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, label TEXT NOT NULL, style TEXT NOT NULL, category TEXT NOT NULL,
  svg TEXT NOT NULL, fingerprint TEXT NOT NULL, version INTEGER NOT NULL,
  title TEXT NOT NULL, description TEXT NOT NULL, tags TEXT NOT NULL,
  pair_json TEXT, export_json TEXT, index_json TEXT,
  source_root TEXT NOT NULL, source_path TEXT NOT NULL, approved_at TEXT NOT NULL, updated_at TEXT NOT NULL, asset_json TEXT);
CREATE TABLE IF NOT EXISTS icon_usage (
  icon_id TEXT NOT NULL, artboard_id TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (icon_id, artboard_id));
CREATE INDEX IF NOT EXISTS usage_by_artboard ON icon_usage (artboard_id);
CREATE INDEX IF NOT EXISTS icons_when ON icons (id, updated_at);
CREATE TABLE IF NOT EXISTS icon_rows (id TEXT PRIMARY KEY, place TEXT NOT NULL, at TEXT NOT NULL, json TEXT NOT NULL, mark TEXT NOT NULL, index_json TEXT);
CREATE INDEX IF NOT EXISTS icon_rows_when ON icon_rows (id, at);
CREATE TRIGGER IF NOT EXISTS icon_row_gone AFTER DELETE ON icons BEGIN DELETE FROM icon_rows WHERE id = OLD.id; END;
`;

const COLUMNS = ["id", "name", "label", "style", "category", "svg", "fingerprint", "version", "title", "description", "tags",
  "pair_json", "export_json", "index_json", "source_root", "source_path", "approved_at", "updated_at", "asset_json", "folder"];
const PUT = `INSERT INTO icons (${COLUMNS.join(", ")}) VALUES (${COLUMNS.map((c) => `$${c}`).join(", ")})
  ON CONFLICT (id) DO UPDATE SET ${COLUMNS.slice(1).map((c) => `${c} = excluded.${c}`).join(", ")}`;

/** What an icon must be before a single row is written. */
function checkIcon(raw) {
  if (raw === null || typeof raw !== "object") throw new Error("an icon must be an object");
  if (typeof raw.id !== "string" || raw.id === "" || raw.id.length > 300) throw new Error("an icon needs an id");
  if (typeof raw.svg !== "string" || !/<svg[\s>]/.test(raw.svg)) throw new Error(`icon ${raw.id}: its SVG code is missing`);
  return raw;
}

const tagsOf = (tags) => JSON.stringify(Array.isArray(tags) ? tags.filter((t) => typeof t === "string") : []);

const columnsOf = (i, now, { settings, folders }) => ({
  id: i.id, name: text(i.name, i.id), label: text(i.label, i.id), style: text(i.style), category: text(i.category), svg: i.svg,
  fingerprint: text(i.fingerprint), version: Number.isInteger(i.version) ? i.version : 1, title: text(i.title), description: text(i.description),
  tags: tagsOf(i.tags), pair_json: doc(i.pair), export_json: doc(settings.slim(i.exportRecord)), index_json: doc(i.index), source_root: text(i.sourceRoot),
  source_path: text(i.sourcePath), approved_at: text(i.approvedAt, now), updated_at: now, asset_json: doc(i.asset), folder: folders.of(i),
});

/** The usage a save gives, in the order it is listed; null = not given, what is known stays. */
function usageGiven(usage, now) {
  if (!Array.isArray(usage)) return null;
  const at = new Map(usage.filter((u) => typeof u?.artboardId === "string").map((u) => [u.artboardId, text(u.at, now)]));
  return [...at].map(([artboardId, when]) => ({ artboardId, at: when })).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.artboardId < b.artboardId ? -1 : 1));
}

/** One icon in a list: everything but its SVG code and its documents — without the closing bracket, its usage follows. */
const lineOf = (r) => `{"id":${q(r.id)},"name":${q(r.name)},"label":${q(r.label)},"style":${q(r.style)},"category":${q(r.category)},"svgBytes":${r.svg.length},`
  + `"fingerprint":${q(r.fingerprint)},"version":${r.version},"title":${q(r.title)},"description":${q(r.description)},"tags":${r.tags},"sourceRoot":${q(r.source_root)},"folder":${q(r.folder)},`
  + `"sourcePath":${q(r.source_path)},"approvedAt":${q(r.approved_at)},"updatedAt":${q(r.updated_at)},"exported":${r.export_json !== null},"asset":${r.asset_json ?? "null"}`;

/** In short: its version, its file's "size:time", when it was saved, and what the drawing is (sha256, 16 signs: finished files name the drawing they were made from by it). */
const markOf = (r) => `${q(r.id)}:[${r.version},${q(r.fingerprint)},${q(r.updated_at)},${q(createHash("sha256").update(r.svg).digest("hex").slice(0, 16))}]`;

/** An icon as `putIcons` takes it, as text: what the journal keeps; `group`: its group's id (null = Ungrouped, groups.mjs). */
const wholeOf = (r, usage, group) => `{"id":${q(r.id)},"name":${q(r.name)},"label":${q(r.label)},"style":${q(r.style)},"category":${q(r.category)},"svg":${q(r.svg)},`
  + `"fingerprint":${q(r.fingerprint)},"version":${r.version},"title":${q(r.title)},"description":${q(r.description)},"tags":${r.tags},"pair":${r.pair_json ?? "null"},`
  + `"exportRecord":${r.export_json ?? "null"},"index":${r.index_json ?? "null"},"usage":${q(usage)},"sourceRoot":${q(r.source_root)},"folder":${q(r.folder)},"sourcePath":${q(r.source_path)},`
  + `"approvedAt":${q(r.approved_at)},"asset":${r.asset_json ?? "null"},"groupId":${group ?? 0}}`;

/** SVG texts kept ready, at most this many characters. */
const SVG_KEPT = 64 * 1024 * 1024;

/** What is read again and again, kept in memory and changed with every write. */
function createIconTexts(db, memory, groups) {
  const usageOne = db.prepare("SELECT artboard_id, at FROM icon_usage WHERE icon_id = ? ORDER BY at, artboard_id");
  const svgOne = db.prepare("SELECT svg FROM icons WHERE id = ?");
  const lines = () => memory.get("icon lines", () => new Map(db.prepare("SELECT id, place, json, index_json FROM icon_rows").all().map((r) => [r.id, { id: r.id, place: r.place, json: r.json, index: r.index_json }])));
  const marks = () => memory.get("icon marks", () => new Map(db.prepare("SELECT id, mark FROM icon_rows ORDER BY id").all().map((r) => [r.id, r.mark])));
  const usageText = (list) => `,"usage":${q(list)},"usedIn":${q(list.map((u) => u.artboardId))}}`;
  const usageOf = (id) => usageOne.all(id).map((u) => ({ artboardId: u.artboard_id, at: u.at }));
  const allUsage = () => {
    const by = new Map();
    for (const u of db.prepare("SELECT icon_id, artboard_id, at FROM icon_usage WHERE icon_id IN (SELECT id FROM icons) ORDER BY at, artboard_id").all()) {
      const had = by.get(u.icon_id), one = { artboardId: u.artboard_id, at: u.at };
      if (had === undefined) by.set(u.icon_id, [one]); else had.push(one);
    }
    return new Map([...lines().keys()].map((id) => [id, usageText(by.get(id) ?? [])]));
  };
  const used = (id) => {
    const kept = memory.get("icon usage", allUsage);
    if (!kept.has(id)) kept.set(id, usageText(usageOf(id)));
    return kept.get(id);
  };
  const some = (kept, ids) => ids.flatMap((id) => { const hit = kept.get(id); return hit === undefined ? [] : [hit]; });
  const sorted = () => memory.get("icon order", () => [...lines().values()].sort(byPlace));
  const svgText = (id) => {
    const kept = memory.get("icon svgs", () => ({ texts: new Map(), size: 0 }));
    const had = kept.texts.get(id);
    if (had !== undefined) return [had];
    const row = svgOne.get(id);
    if (row === undefined) return [];
    const line = `${q(id)}:${q(row.svg)}`;
    if (kept.size + line.length > SVG_KEPT) { kept.texts.clear(); kept.size = 0; }
    kept.texts.set(id, line);
    kept.size += line.length;
    return [line];
  };
  const listed = (rows) => answer("icons", "list", rows.map((r) => r.json + groups.textOf(r.id) + used(r.id)));
  const indexed = (rows) => answer("indexes", "map", rows.filter((r) => r.index !== null).map((r) => `${q(r.id)}:${r.index}`));
  return {
    usageOf,
    list: (ids) => (ids === null ? memory.get("icon list", () => listed(sorted())) : listed(some(lines(), ids))),
    indexes: (ids) => (ids === null ? memory.get("icon indexes", () => indexed([...lines().values()])) : indexed(some(lines(), ids))),
    saved: (ids) => (ids === null ? memory.get("icon saved", () => answer("icons", "map", [...marks().values()])) : answer("icons", "map", some(marks(), ids))),
    svgs: (ids) => answer("svgs", "map", [...new Set(ids ?? [])].flatMap(svgText)),
    /** An icon was written (`r`, its new mark) or taken out (null): only its own texts change. */
    changed(id, r, now) {
      const line = memory.peek("icon lines"), mark = memory.peek("icon marks"), svgs = memory.peek("icon svgs");
      if (r === null) { line?.delete(id); mark?.delete(id); memory.peek("icon usage")?.delete(id); }
      else { line?.set(id, { id, place: r.source_path, json: lineOf(r), index: r.index_json }); mark?.set(id, now); }
      svgs?.texts.delete(id);
      memory.drop("icon order", "icon list", "icon indexes", "icon saved", "file links");
    },
    /** An icon got its similarity index; nothing else of it is another one. */
    indexChanged(id, index) {
      const line = memory.peek("icon lines")?.get(id);
      if (line !== undefined) line.index = index;
      memory.drop("icon indexes");
    },
    /** An icon came or left: the artboards' list names the ones that left (links.mjs). */
    cameOrLeft: () => memory.drop("artboard list"),
    /** These icons are used by other artboards than before. */
    usageChanged(ids) {
      const kept = memory.peek("icon usage");
      for (const id of ids) kept?.delete(id);
      memory.drop("icon list");
    },
  };
}

/** The place of version `n`'s file: beside the current one's, by the name the pair document has for it. */
function placeOf(old, pair, n) {
  const own = Array.isArray(pair?.versions) ? pair.versions.find((v) => v?.version === n)?.svgPath : null;
  return typeof own === "string" && own !== "" ? old.source_path.slice(0, old.source_path.lastIndexOf("/") + 1) + own.slice(own.lastIndexOf("/") + 1) : old.source_path;
}

/** An icon with one of its earlier drawings (`had`) as the current one: number, file name and choice follow, the rest stays. */
function withDrawing(old, had) {
  const pair = undoc(old.pair_json), asset = undoc(old.asset_json), at = placeOf(old, pair, had.version);
  return {
    ...Object.fromEntries(COLUMNS.map((c) => [c, old[c]])), svg: had.svg, version: had.version, fingerprint: had.fingerprint, source_path: at, updated_at: new Date().toISOString(),
    pair_json: pair === null ? null : doc({ ...pair, preferred: had.version }),
    asset_json: asset === null ? null : doc({ ...asset, version: had.version, fingerprint: had.fingerprint, svgPath: at, svgName: at.slice(at.lastIndexOf("/") + 1) }),
  };
}

/** An icon with the drawing of another copy of it (`other`, a row) as the current one: with it go its number, file, record and place; the words, the finished files' record and the names the user gave stay. */
function withOther(old, other) {
  const asset = undoc(old.asset_json), theirs = undoc(other.asset_json);
  return {
    ...Object.fromEntries(COLUMNS.map((c) => [c, other[c]])), ...Object.fromEntries(["id", "label", "style", "category", "export_json"].map((c) => [c, old[c]])),
    ...Object.fromEntries([["title", ""], ["description", ""], ["tags", "[]"]].map(([c, none]) => [c, old[c] === none ? other[c] : old[c]])),
    index_json: other.index_json ?? old.index_json, updated_at: new Date().toISOString(),
    asset_json: theirs === null ? old.asset_json : doc({ ...theirs, id: old.id, ...(asset === null ? {} : { label: asset.label, category: asset.category, tags: asset.tags }) }),
  };
}

/** An earlier drawing of this number: the database's own newest, else the one taken from its file (iconfiles.mjs). */
const DRAWN_AT = `SELECT version, fingerprint, svg FROM (SELECT version, fingerprint, svg, seq FROM icon_versions WHERE icon_id = ?1 AND version = ?2
  UNION ALL SELECT version, size || ':' || CAST(mtime AS INTEGER), svg, -1 FROM icon_drawings WHERE icon_id = ?1 AND version = ?2) ORDER BY seq DESC LIMIT 1`;

export function createIcons({ db, memory, settings, folders, history, journal, step, aliases, groups, places }) {
  const get = db.prepare("SELECT * FROM icons WHERE id = ?"), put = db.prepare(PUT), drop = db.prepare("DELETE FROM icons WHERE id = ?");
  const unuse = db.prepare("DELETE FROM icon_usage WHERE icon_id = ?"), use = db.prepare("INSERT OR REPLACE INTO icon_usage (icon_id, artboard_id, at) VALUES (?, ?, ?)");
  const putLine = db.prepare("INSERT OR REPLACE INTO icon_rows (id, place, at, json, mark, index_json) VALUES (?, ?, ?, ?, ?, ?)");
  const indexIcon = db.prepare("UPDATE icons SET index_json = ? WHERE id = ?"), indexLine = db.prepare("UPDATE icon_rows SET index_json = ? WHERE id = ?");
  // an icon the database never had, but its finished files (2026-12-26, filelinks.mjs): that it was taken out is noted all the same
  const gone = db.prepare("INSERT OR IGNORE INTO removed_icons (icon_id, label, at) SELECT id, stem, strftime('%Y-%m-%dT%H:%M:%fZ', 'now') FROM packages WHERE id = ? AND EXISTS (SELECT 1 FROM package_icons WHERE icon_id = ?)");
  const leftFiles = () => { memory.drop("file links", "artboard list"); return 0; };
  const texts = createIconTexts(db, memory, groups), drawn = db.prepare(DRAWN_AT);
  const line = (r) => { const mark = markOf(r); putLine.run(r.id, r.source_path, r.updated_at, lineOf(r), mark, r.index_json); return mark; };
  /** The same drawing, words, documents and usage: nothing is written, and "saved at" stays what it was. */
  const same = (old, now, given) => COLUMNS.every((c) => old[c] === now[c] || c === "updated_at" || (c === "approved_at" && !given.approvedAt));

  const putOne = ({ now, usage, given }) => {
    const old = get.get(now.id), had = old === undefined ? [] : texts.usageOf(now.id);
    const usageStays = usage === null || q(had) === q(usage);
    if (old !== undefined && usageStays && same(old, now, given)) return;
    put.run(now);
    const mark = line(now);
    if (!usageStays) { unuse.run(now.id); for (const u of usage) use.run(now.id, u.artboardId, u.at); }
    if (old === undefined) { groups.placeNew(now.id, given.groupId); places.came(now); } // a style icon joins its base icon; one brought back is in its group again
    journal.add("icon", now.id, { before: old === undefined ? null : wholeOf(old, had, groups.of(now.id)), name: now.label });
    texts.changed(now.id, now, mark);
    history.changed(now.id);
    if (!usageStays || old === undefined) texts.usageChanged([now.id]);
    if (old === undefined) texts.cameOrLeft();
  };
  const dropRow = (id) => {
    drop.run(id);
    texts.changed(id, null);
    history.changed(id);
    texts.cameOrLeft();
  };
  const removeOne = (id) => {
    const old = get.get(id);
    if (old === undefined) return gone.run(id, id).changes > 0 ? leftFiles() : 0;
    const had = texts.usageOf(id), group = groups.of(id);
    dropRow(id);
    unuse.run(id);
    journal.add("icon", id, { before: wholeOf(old, had, group), name: null });
    return 1;
  };
  const takeOver = (old, other) => putOne({ now: withOther(old, other), usage: null, given: {} });

  /**
   * One icon of a save. Under another id of one the database has (aliases.mjs) it is no second icon: a newer version of it
   * redraws that one, any other is left out; one that was taken out comes back as itself. Answers whether it was taken.
   */
  const putGiven = (item, now) => {
    const { given } = item, id = aliases.iconOf(given.id), kept = id === given.id ? null : get.get(id);
    if (kept === null) { putOne(item); return true; }
    if (kept === undefined) { putOne({ ...item, now: { ...item.now, id, asset_json: doc(given.asset === undefined ? null : { ...given.asset, id }), updated_at: now } }); return true; }
    if (item.now.svg === kept.svg || item.now.version <= kept.version) return false;
    takeOver(kept, item.now);
    return true;
  };

  /** Within the step of a caller. Answers 0 when it is not there. */
  const indexOne = ({ id, index }) => {
    const json = doc(index), known = indexIcon.run(json, String(id)).changes;
    if (known === 0) return 0;
    indexLine.run(json, String(id));
    texts.indexChanged(String(id), json);
    return 1;
  };

  /** An earlier drawing becomes the current one, within the step of a caller. Answers 0 when there is no such drawing. */
  const showOne = ({ id, version }) => {
    const old = get.get(String(id)), had = old === undefined || old.version === version ? undefined : drawn.get(old.id, Number(version));
    if (had === undefined) return old !== undefined && old.version === version ? 1 : 0;
    putOne({ now: withDrawing(old, had), usage: null, given: {} });
    return 1;
  };

  return {
    texts,
    /** One icon, within the step of a caller that takes out more than icons (leaving.mjs). */
    removeOne,
    showOne,
    /** For icons that are there twice (twins.mjs), within its step: the whole row; its drawing given to another row; the row gone, without a word that it was taken out. */
    rowOf: (id) => get.get(id),
    takeOver,
    dropTwin: dropRow,
    indexOne,
    /** Icons got their folder's name: their lines say it. */
    relabelled(ids) { for (const id of ids) line(get.get(id)); },
    catchUp() {
      for (const { id } of db.prepare("SELECT i.id FROM icons i LEFT JOIN icon_rows r ON r.id = i.id WHERE r.at IS NOT i.updated_at").all()) line(get.get(id));
      db.exec("DELETE FROM icon_rows WHERE id NOT IN (SELECT id FROM icons)");
    },
    /** Answers how many were taken (`putGiven`). */
    putIcons(list) {
      const now = new Date().toISOString();
      const items = list.map(checkIcon).map((i) => ({ given: i, now: columnsOf(i, now, { settings, folders }), usage: usageGiven(i.usage, now) }));
      return step(() => items.filter((item) => putGiven(item, now)).length);
    },
    /** Another drawing of an icon it has (an edit on a sheet, 2026-12-27): its words, documents and usage stay. Answers 0 when it is not there. */
    redrawIcon({ id, svg, fingerprint }) {
      const old = get.get(checkIcon({ id, svg }).id);
      if (old === undefined) return 0;
      const asset = undoc(old.asset_json), stamp = text(fingerprint, old.fingerprint);
      const now = { ...Object.fromEntries(COLUMNS.map((c) => [c, old[c]])), svg, fingerprint: stamp, updated_at: new Date().toISOString(), asset_json: asset === null ? null : doc({ ...asset, fingerprint: stamp }) };
      return step(() => { putOne({ now, usage: null, given: {} }); return 1; });
    },
    /** Generate SVG's version choice (2026-12-28). */
    showIconVersion: (o) => step(() => showOne(o)),
    /**
     * An icon's similarity index (2026-12-28; "Icons indexing" in the SVG builder has no folder to write it into). It is made
     * from the icon and can be made again: the icon stays "saved at" as it was, and the journal has no line of it.
     */
    putIconIndex: (o) => step(() => indexOne(o)),
    /** Icons leave with their usage (an approval taken back); answers how many were there. */
    removeIcons: (ids) => step(() => (idsOf(ids) ?? []).reduce((n, id) => n + removeOne(id), 0)),
    iconDocs(id) {
      const r = get.get(id);
      return r === undefined ? null : { pair: undoc(r.pair_json), exportRecord: settings.whole(undoc(r.export_json)), index: undoc(r.index_json) };
    },
  };
}
