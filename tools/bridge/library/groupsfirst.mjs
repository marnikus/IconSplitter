// tools/bridge/library/groupsfirst.mjs — the folder names become groups, ONCE (schema 12, 2026-12-30,
// docs/current/sor/library-db-groups.md; user: "the folder names become groups, once"). A database from before is copied
// whole first (`<file>.before-groups-<day>`), then each icon goes into the group named after the folder it was taken from
// (`icons.folder`, folders.mjs). That is one step: interrupted, nothing of it is there, and the next opening does it again.
// Done once, it is noted in `meta` and never done again: an icon that comes later is Ungrouped, and no group follows a folder.
// Nothing is taken away: `icons.folder` and every other column stay as they are.
import { existsSync, renameSync, rmSync } from "node:fs";
import { UNGROUPED } from "./groups.mjs";

/** The schema that brought groups. */
export const GROUPS_SCHEMA = 12;
const DONE = "groups";
const isDone = (db) => db.prepare("SELECT 1 FROM meta WHERE key = ?").get(DONE) !== undefined;

const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * Before a database from before (`before`: its schema) is changed: the whole of it as ONE file beside it (with what is
 * still in its -wal log). One that has its groups needs none (they were made, taken back and made again on one day). A copy already made today is the older state still: it stays. No copy, no change: it throws.
 */
export function copyBeforeGroups(db, file, before) {
  if (before === 0 || before >= GROUPS_SCHEMA || file === ":memory:" || isDone(db)) return null;
  const to = `${file}.before-groups-${day()}`, part = `${to}.part`;
  if (existsSync(to)) return to;
  rmSync(part, { force: true });
  db.prepare("VACUUM INTO ?").run(part);
  renameSync(part, to);
  return to;
}

const partsOf = (folder) => folder.split(/[\\/]/).filter((p) => p !== "");

/** Folder label → group name: its last part; two folders with the same last part say the one before it too. */
export function startNames(folders) {
  const leaf = (f) => partsOf(f).slice(-1).join(""), times = new Map();
  for (const f of folders) times.set(leaf(f).toLowerCase(), (times.get(leaf(f).toLowerCase()) ?? 0) + 1);
  const used = new Set([UNGROUPED.toLowerCase()]), out = new Map();
  for (const f of [...folders].sort()) {
    const base = (times.get(leaf(f).toLowerCase()) ?? 0) > 1 ? partsOf(f).slice(-2).join(" › ") : leaf(f);
    let name = base, n = 1;
    while (name === "" || used.has(name.toLowerCase())) name = `${base || "Folder"} (${++n})`;
    used.add(name.toLowerCase());
    out.set(f, name);
  }
  return out;
}

/** The first groups, from the folder labels (call within one step). Answers group name → icons put in it; null = done before. */
export function fillFirstGroups(db, journal) {
  if (isDone(db)) return null;
  const folders = db.prepare("SELECT DISTINCT folder FROM icons WHERE folder <> '' AND id NOT IN (SELECT icon_id FROM icon_group_members)").all().map((r) => r.folder);
  const names = startNames(folders), when = new Date().toISOString(), counts = {};
  db.exec("CREATE TEMP TABLE IF NOT EXISTS first_groups (folder TEXT PRIMARY KEY, group_id INTEGER NOT NULL); DELETE FROM temp.first_groups");
  const add = db.prepare("INSERT INTO icon_groups (name, created_at, updated_at) VALUES (?, ?, ?) ON CONFLICT (name) DO NOTHING");
  const idOf = db.prepare("SELECT id FROM icon_groups WHERE name = ?"), link = db.prepare("INSERT INTO temp.first_groups (folder, group_id) VALUES (?, ?)");
  for (const [folder, name] of names) {
    if (add.run(name, when, when).changes > 0) journal.add("group", String(idOf.get(name).id), { before: null, name, cause: "folders" });
    link.run(folder, idOf.get(name).id);
  }
  db.exec("INSERT OR IGNORE INTO icon_group_members (icon_id, group_id) SELECT i.id, f.group_id FROM icons i JOIN temp.first_groups f ON f.folder = i.folder");
  for (const r of db.prepare("SELECT g.name, count(*) AS n FROM icon_group_members m JOIN icon_groups g ON g.id = m.group_id GROUP BY g.id").all()) counts[r.name] = r.n;
  db.exec("DROP TABLE temp.first_groups");
  db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)").run(DONE, `from folders ${when}`);
  return counts;
}
