// tools/bridge/library/db.mjs — the helper-owned library database (2026-12-18,
// docs/current/sor/library-db.md). One SQLite file on the user's own disk keeps
// every APPROVED icon (its SVG code, metadata, usage and its whole pair / export
// / index documents), every sheet template and every final artboard — so the app
// can work from it without a browser folder permission, and nothing depends on
// the browser's own storage. The folder method stays; this is the second option.
//
// Every table keeps the item's WHOLE document as JSON beside the columns that
// are searched, so nothing a JSON file holds is lost if the file goes. What is
// asked again and again is kept ready beside it (2026-12-26, library-db-speed.md).
// SQLite is Node's own (`node:sqlite`, no package to install); a Node without
// it gets a reason, never a crash. Nothing here logs a document's content.
//
// This file opens the database and joins its modules: icons.mjs, packages.mjs,
// sheets.mjs, cells.mjs, counts.mjs, folders.mjs, aliases.mjs, links.mjs, filelinks.mjs and leaving.mjs (what belongs to what), state.mjs, files.mjs, journal.mjs, iconfiles.mjs and pictures.mjs (every SVG version and AI
// picture of an icon, taken from its files, schema 11), groups.mjs and groupsfirst.mjs (the icons' groups, schema 12),
// iconparts.mjs (one version or AI picture taken out, chosen, pasted over: schema 13), twins.mjs (one icon that came twice).

import { mkdirSync } from "node:fs";
import path from "node:path";
import { ALIAS_TABLE, createAliases } from "./aliases.mjs";
import { CELL_TABLES, clearOldLinks, fillCellsFirst, SHEET_COLUMNS, SHEET_VIEWS } from "./cells.mjs";
import { COUNT_COLUMNS, COUNT_TRIGGERS, countFirst } from "./counts.mjs";
import { openFiles } from "./files.mjs";
import { createFileLinks, FILE_LINK_TABLES, linkFilesFirst } from "./filelinks.mjs";
import { createFolders, FOLDER_COLUMNS } from "./folders.mjs";
import { createGroups, GROUP_TABLES } from "./groups.mjs";
import { copyBeforeGroups, fillFirstGroups } from "./groupsfirst.mjs";
import { createHistory } from "./history.mjs";
import { createIconFiles, ICON_FILE_TABLES } from "./iconfiles.mjs";
import { createIconParts, ICON_PART_TABLES } from "./iconparts.mjs";
import { createIcons, ICON_TABLES } from "./icons.mjs";
import { createJournal, JOURNAL_TABLE } from "./journal.mjs";
import { createLeaving, LEAVING_COLUMNS, LEAVING_INDEX } from "./leaving.mjs";
import { createLinks, linkFirst, LINK_TABLES } from "./links.mjs";
import { createMemory, idsOf } from "./memory.mjs";
import { createPackages, PACKAGE_TABLES } from "./packages.mjs";
import { openPictures } from "./pictures.mjs";
import { createSettings, SETTINGS_TABLE } from "./settings.mjs";
import { createSheets, SHEET_TABLES } from "./sheets.mjs";
import { createState, STATE_TABLES } from "./state.mjs";
import { createPlaces, createTwins } from "./twins.mjs";

export const LIBRARY_SCHEMA = 13;

/** Columns added after schema 1 — a file made earlier gains them when it is opened (its rows keep NULL there). */
const ADDED_COLUMNS = [["icons", "asset_json", "TEXT"], ["documents", "rev", "INTEGER NOT NULL DEFAULT 0"], ...SHEET_COLUMNS, ...COUNT_COLUMNS, ...FOLDER_COLUMNS, ...LEAVING_COLUMNS];

const META = "CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);";
/**
 * NORMAL: a save does not wait for the disk itself (0.02 instead of 0.8 ms). A crash of the app or the helper loses
 * nothing; a power cut may lose the last moments, never the file. The cache holds the pages of the whole lists. The log
 * is folded into the file in a quiet moment (`foldLater`), not in the middle of a large save.
 */
const PRAGMAS = "PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA cache_size = -65536; PRAGMA wal_autocheckpoint = 16000;";

/** How long nothing is written before the log is folded into the file. */
const QUIET_MS = 3000;

/** After a save, in a quiet moment: old history entries go, and the log is folded into the file. */
function foldLater(db, journal) {
  let timer = null;
  const fold = () => { timer = null; try { journal.trim(); db.exec("PRAGMA wal_checkpoint(PASSIVE)"); } catch { /* closed, or busy: the next save asks again */ } };
  return { wrote() { clearTimeout(timer); timer = setTimeout(fold, QUIET_MS); timer.unref(); }, stop: () => clearTimeout(timer) };
}

/** All of `work` or none of it; what was kept in memory from a write taken back is forgotten. */
const inOneStep = (db, { wrote, forget }) => (work) => {
  db.exec("BEGIN");
  try { const out = work(); db.exec("COMMIT"); wrote(); return out; } catch (err) { db.exec("ROLLBACK"); forget(); throw err; }
};

/** How each kind of journal entry is put back: `items` its "before", `remove` its id when it did not exist before. */
const REVERTS = {
  icon: (p, { items, remove }) => (items.length === 0 ? p.icons.removeIcons(remove) : p.icons.putIcons(items)),
  document: (p, { items, remove }) => p.state.putDocuments(items, remove),
  package: (p, { items, remove }) => p.packages.putPackages({ items, remove }),
  template: (p, { items, remove }) => p.sheets.templates.put({ items, remove }),
  artboard: (p, { items, remove }) => p.sheets.artboards.put({ items, remove }),
  group: (p, { e }) => p.groups.revertGroup(e),
  "group-move": (p, { e }) => p.groups.revertGroup(e),
  "icon-part": (p, { e }) => p.iconParts.revertPart(e),
};

/** Puts a journal entry's "before" back through the ordinary writers — so the revert is journaled too (it can be reverted). */
function revertChange(parts, seq) {
  const e = parts.journal.entry(seq), put = e === null ? undefined : REVERTS[e.kind];
  if (e === null) return { ok: false, reason: "that change is not in the journal (any more)" };
  if (put === undefined) return { ok: false, reason: `a change of kind “${e.kind}” cannot be put back by this helper` };
  put(parts, { e, items: e.before === null ? [] : [e.before], remove: e.before === null ? [e.id] : [] });
  return { ok: true, kind: e.kind, id: e.id };
}

function status(db, file, state) {
  const count = (table) => db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;
  return { path: file, schema: LIBRARY_SCHEMA, counts: { icons: count("icons"), templates: count("templates"), artboards: count("artboards"), usage: count("icon_usage"), packages: count("packages"), settings: state.count() } };
}

/** The tables as they are now; what an older file lacks is made from what it has. `files`: the kept lists of JSON files. Answers the parts that read and write them. */
function prepare(db, { files, pictures, file }) {
  db.exec(PRAGMAS);
  db.exec(META);
  const before = Number(db.prepare("SELECT value FROM meta WHERE key = 'schema'").get()?.value ?? 0);
  copyBeforeGroups(db, file, before); // a database from before is copied whole before anything of it changes (groupsfirst.mjs)
  clearOldLinks(db, before);
  db.exec(ICON_TABLES + SHEET_TABLES + PACKAGE_TABLES + SETTINGS_TABLE + STATE_TABLES + JOURNAL_TABLE + ALIAS_TABLE + LINK_TABLES + CELL_TABLES + FILE_LINK_TABLES + ICON_FILE_TABLES + ICON_PART_TABLES + GROUP_TABLES);
  for (const [table, column, type] of ADDED_COLUMNS) { // table_xinfo: generated columns too
    if (!db.prepare(`PRAGMA table_xinfo(${table})`).all().some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
  db.exec(SHEET_VIEWS + COUNT_TRIGGERS + LEAVING_INDEX);
  const memory = createMemory(db), settings = createSettings(db), journal = createJournal(db);
  const log = foldLater(db, journal), step = inOneStep(db, { wrote: log.wrote, forget: () => { memory.forget(); settings.forget(); } });
  const ctx = { db, memory, settings, journal, step, folders: createFolders(db, files), history: createHistory({ db, memory }), aliases: createAliases({ db, memory, step }), groups: createGroups({ db, memory, journal, step }), places: createPlaces({ db, memory }) };
  const icons = createIcons(ctx), packages = createPackages(ctx), sheets = createSheets(ctx, icons.texts.usageChanged), state = createState(db, journal, step);
  const catchUp = () => step(() => { icons.catchUp(); packages.catchUp(); });
  step(() => {
    linkFirst(db, before);
    fillCellsFirst(db, before);
    linkFilesFirst(db, before);
    countFirst(db, before);
    if (before < 10) db.exec("DELETE FROM icon_rows"); // the lines of a list say the folder too: `catchUp` makes them again
    db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('schema', ?)").run(String(LIBRARY_SCHEMA));
  });
  step(() => icons.relabelled(ctx.folders.fill()));
  if (step(() => fillFirstGroups(db, journal)) !== null) memory.forget(); // after the labels: each icon's folder is known
  catchUp();
  memory.onOthers(catchUp);
  const iconFiles = createIconFiles({ db, step, history: ctx.history, pictures });
  const iconParts = createIconParts({ ...ctx, icons, pictures });
  return { ...ctx, icons, packages, sheets, state, log, iconFiles, iconParts, links: createLinks(db), fileLinks: createFileLinks(ctx), leaving: createLeaving({ ...ctx, icons, packages, sheets }), twins: createTwins({ ...ctx, icons, artboards: sheets.artboards }) };
}

/** The lists as ready bytes, whole answers of the helper: `ids` null = all. */
const readyLists = ({ icons, packages, sheets, links, history }) => ({
  icons: (ids) => icons.texts.list(ids), indexes: (ids) => icons.texts.indexes(ids), savedIcons: (ids) => icons.texts.saved(ids), svgs: (ids) => icons.texts.svgs(ids),
  iconPairs: (ids) => history.pairs(ids), iconDrawings: (ids) => history.drawings(ids),
  packages: () => packages.texts.list(), savedPackages: (ids) => packages.texts.saved(ids), templates: () => sheets.templates.list(),
  artboards: () => sheets.artboards.list(() => `,"removed":${JSON.stringify(links.removedOnSheets())}`),
});

/** Every function looks first whether another program wrote to the file. */
const watched = (memory, functions) => Object.fromEntries(Object.entries(functions).map(([name, fn]) => [name, (...args) => { memory.fresh(); return fn(...args); }]));

/** Icons are saved: another copy of one that is there is known as that one first (twins.mjs), and their files follow. */
function saveIcons({ icons, places, aliases, sheets, iconFiles }, list) {
  const copies = places.copiesIn(list, aliases.has);
  if (Object.keys(copies).length > 0) aliases.putAliases(copies, sheets.artboards);
  const saved = icons.putIcons(list);
  iconFiles.later(list.map((i) => i?.id).filter((id) => typeof id === "string").map(aliases.iconOf));
  return saved;
}

function libraryOf(parts, ready) {
  const { icons, packages, sheets, state, journal, settings, links, fileLinks, aliases, leaving, iconFiles, iconParts, groups, twins } = parts;
  const read = (bytes, name) => JSON.parse(String(bytes))[name];
  return {
    putIcons: (list) => saveIcons(parts, list), listTwins: twins.listTwins, mergeTwins: twins.mergeTwins,
    importIconFiles: (ids) => iconFiles.importFiles(idsOf(ids) ?? []), iconPicture: (id, rel) => iconFiles.pictureOf(id, rel), iconFileCounts: () => iconFiles.counts(),
    takeOutPart: iconParts.takeOutPart, choosePicture: iconParts.choosePicture, replacePicture: iconParts.replacePicture, stepPart: iconParts.stepPart,
    redrawIcon: icons.redrawIcon, showIconVersion: icons.showIconVersion, putIconIndex: icons.putIconIndex, removeIcons: icons.removeIcons, iconDocs: icons.iconDocs, putPackages: packages.putPackages, packageFiles: packages.packageFiles,
    packageTexts: packages.packageTexts, putTemplates: sheets.templates.put, putArtboards: sheets.artboards.put, putAliases: (map) => aliases.putAliases(map, sheets.artboards), ...links, ...fileLinks, ...leaving,
    listIcons: (ids = null) => read(ready.icons(ids), "icons"), iconIndexes: (ids = null) => read(ready.indexes(ids), "indexes"), iconSvgs: (ids) => read(ready.svgs(idsOf(ids)), "svgs"),
    iconPairs: (ids = null) => read(ready.iconPairs(idsOf(ids)), "pairs"), iconDrawings: (ids) => read(ready.iconDrawings(idsOf(ids)), "drawings"),
    savedIcons: (ids = null) => read(ready.savedIcons(idsOf(ids)), "icons"), savedPackages: (ids = null) => read(ready.savedPackages(idsOf(ids)), "packages"),
    listPackages: () => read(ready.packages(), "packages").map((p) => ({ ...p, record: settings.whole(p.record) })),
    listTemplates: () => read(ready.templates(), "templates"), listArtboards: () => read(ready.artboards(), "artboards"),
    listChanges: (o) => journal.list(o), revertChange: (seq) => revertChange(parts, seq), putDocuments: (items) => state.putDocuments(items), getDocuments: (keys) => state.getDocuments(keys),
    listGroups: groups.listGroups, createGroup: groups.createGroup, renameGroup: groups.renameGroup, removeGroup: groups.removeGroup, moveToGroup: groups.moveToGroup, stepGroups: groups.stepGroups,
  };
}

/** `{ ok: true, lib }`, or `{ ok: false, reason }` when this Node has no SQLite or the file cannot be opened. */
export async function openLibrary(file) {
  let sqlite;
  try { sqlite = await import("node:sqlite"); } catch { return { ok: false, reason: "this Node.js has no built-in SQLite — update Node.js to version 22.13 or newer" }; }
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    const db = new sqlite.DatabaseSync(file), files = openFiles(sqlite, file), pictures = openPictures(sqlite, file), parts = prepare(db, { files, pictures, file }), ready = watched(parts.memory, readyLists(parts));
    return { ok: true, lib: {
      ...watched(parts.memory, libraryOf(parts, ready)), ready, state: parts.state, files,
      path: file, status: () => status(db, file, parts.state), close: () => { parts.log.stop(); void parts.iconFiles.stop(); files.close(); pictures.close(); db.close(); },
      /** Waits until the files of the icons saved last are imported (tests, a switch of the database). */
      settled: () => parts.iconFiles.settled().then(() => undefined),
      /** What the quiet moment after a save does (tests). */
      trimJournal: () => parts.journal.trim(),
      // the whole database as ONE file: copying the file by hand misses what still sits in its -wal log (2026-12-22)
      backup: (to) => { db.prepare("VACUUM INTO ?").run(to); },
    } };
  } catch (err) {
    return { ok: false, reason: `the library database could not be opened: ${err instanceof Error ? err.message : "unknown error"}` };
  }
}
