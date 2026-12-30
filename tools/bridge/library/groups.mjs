// tools/bridge/library/groups.mjs — groups of icons, kept only in the library database (schema 12, 2026-12-30,
// docs/current/sor/library-db-groups.md; user: "use only groups and it a virtual group where icons belong but not use any
// folders or anything connecting to folders"). Every icon is in exactly one group: a row in `icon_group_members`, or none =
// "Ungrouped" (id 0 in answers). A group is a name and nothing else: no folder, no path. Deleting a group moves its icons to
// Ungrouped, never deletes one. Every change is one compact journal line (`group`, `group-move`) that can be reverted.
// The membership is a table of its own: an icon's row in `icons` is ~100 KB, moving thousands of icons must not rewrite them.
import { ICON_OF } from "./aliases.mjs";
import { q } from "./memory.mjs";

export const UNGROUPED = "Ungrouped";
const NAME_MAX = 80;

export const GROUP_TABLES = `
CREATE TABLE IF NOT EXISTS icon_groups (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE COLLATE NOCASE, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS icon_group_members (icon_id TEXT PRIMARY KEY, group_id INTEGER NOT NULL) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS icon_group_members_by_group ON icon_group_members (group_id);
CREATE TRIGGER IF NOT EXISTS icon_group_gone AFTER DELETE ON icons BEGIN DELETE FROM icon_group_members WHERE icon_id = OLD.id; END;
`;

/** A group's name as it is kept; a refusal says why. `taken(name)`: the id of the group that has it, or undefined. */
function cleanName(raw, taken, self = null) {
  const name = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (name === "") throw new Error("a group needs a name");
  if (name.length > NAME_MAX) throw new Error(`a group's name has at most ${NAME_MAX} characters`);
  if (name.toLowerCase() === UNGROUPED.toLowerCase()) throw new Error(`“${UNGROUPED}” is where icons without a group are — choose another name`);
  const other = taken(name);
  if (other !== undefined && other !== self) throw new Error(`a group named “${name}” is there already`);
  return name;
}

/** The statements, prepared once. */
function statementsOf(db) {
  const p = (sql) => db.prepare(sql);
  return {
    names: p("SELECT id, name FROM icon_groups"), members: p("SELECT icon_id, group_id FROM icon_group_members"),
    byName: p("SELECT id FROM icon_groups WHERE name = ?"), one: p("SELECT id, name FROM icon_groups WHERE id = ?"),
    add: p("INSERT INTO icon_groups (name, created_at, updated_at) VALUES (?, ?, ?)"), addAt: p("INSERT INTO icon_groups (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)"),
    rename: p("UPDATE icon_groups SET name = ?, updated_at = ? WHERE id = ?"), drop: p("DELETE FROM icon_groups WHERE id = ?"),
    inGroup: p("SELECT icon_id FROM icon_group_members WHERE group_id = ? ORDER BY icon_id"), empty: p("DELETE FROM icon_group_members WHERE group_id = ?"),
    put: p("INSERT OR REPLACE INTO icon_group_members (icon_id, group_id) VALUES (?, ?)"), out: p("DELETE FROM icon_group_members WHERE icon_id = ?"),
    has: p("SELECT 1 FROM icons WHERE id = ?"), baseGroup: p(`SELECT group_id FROM icon_group_members WHERE icon_id = ${ICON_OF("?1")}`),
    counts: p("SELECT g.id, g.name, g.created_at, g.updated_at, (SELECT count(*) FROM icon_group_members m WHERE m.group_id = g.id AND m.icon_id IN (SELECT id FROM icons)) AS n FROM icon_groups g ORDER BY g.name COLLATE NOCASE, g.id"),
    total: p("SELECT count(*) AS n FROM icons"),
  };
}

/** What is asked for every listed icon, kept in memory: group id → name, icon id → group id. */
function keptOf(memory, s) {
  return {
    names: () => memory.get("group names", () => new Map(s.names.all().map((r) => [r.id, r.name]))),
    members: () => memory.get("icon groups", () => new Map(s.members.all().map((r) => [r.icon_id, r.group_id]))),
    /** Groups or members changed: what lists say of them is made again. */
    changed: (...names) => memory.drop(...names, "icon list"),
  };
}

/** Moves the icons the database has into `group` (null = Ungrouped). Answers where each one was: id → group id (0 = Ungrouped). */
function moveIcons(s, kept, ids, group) {
  const from = {}, members = kept.members();
  for (const id of new Set(ids)) {
    if (typeof id !== "string" || s.has.get(id) === undefined) continue;
    const was = members.get(id) ?? null;
    if (was === group) continue;
    from[id] = was ?? 0;
    if (group === null) s.out.run(id); else s.put.run(id, group);
  }
  kept.changed("icon groups");
  return from;
}

/** The group of a style icon's base icon: `pair_1~bold_geometric` is drawn from `pair_1`. Null: no style icon, no such base icon, or it is Ungrouped. */
function baseGroupOf(s, iconId) {
  const at = iconId.indexOf("~");
  return at < 1 ? null : s.baseGroup.get(iconId.slice(0, at))?.group_id ?? null;
}

const now = () => new Date().toISOString();

/** A new group (`at`: with this id again, an Undo of its removal). `w`: statements, memory, journal. */
function makeGroup(w, name, at = null) {
  const when = now();
  if (at !== null) w.s.addAt.run(at, name, when, when);
  const id = at === null ? Number(w.s.add.run(name, when, when).lastInsertRowid) : at;
  w.journal.add("group", String(id), { before: null, name });
  w.kept.changed("group names");
  return { id, name };
}

/** A group goes; its icons are Ungrouped. Answers the icons it had, and its journal line (`stepGroups`). */
function dropGroup(w, g) {
  const icons = w.s.inGroup.all(g.id).map((r) => r.icon_id);
  w.s.empty.run(g.id);
  w.s.drop.run(g.id);
  const seq = w.journal.add("group", String(g.id), { before: q({ id: g.id, name: g.name, icons }), name: null });
  w.kept.changed("group names", "icon groups");
  return { ids: icons.filter((id) => w.s.has.get(id) !== undefined), seq };
}

/** Icons into `group` (null = Ungrouped): one journal line (`seq`; null = none was moved). */
function moveGroup(w, ids, group) {
  const from = moveIcons(w.s, w.kept, ids, group), moved = Object.keys(from).length, name = group === null ? UNGROUPED : w.kept.names().get(group);
  return { moved, seq: moved === 0 ? null : w.journal.add("group-move", String(group ?? 0), { before: q({ name, from }), name }) };
}

function renameGroupTo(w, g, name) {
  if (name === g.name) return { id: g.id, name };
  w.s.rename.run(name, now(), g.id);
  w.journal.add("group", String(g.id), { before: q({ id: g.id, name: g.name }), name });
  w.kept.changed("group names");
  return { id: g.id, name };
}

function groupCore({ db, memory, journal, step }) {
  const s = statementsOf(db), kept = keptOf(memory, s), w = { s, kept, journal };
  const known = (id) => { const g = Number.isInteger(id) && id > 0 ? s.one.get(id) : undefined; if (g === undefined) throw new Error("there is no such group (any more)"); return g; };
  return {
    s, kept, step, known,
    taken: (name) => s.byName.get(name)?.id, groupOf: (id) => kept.members().get(id) ?? null, target: (id) => (id === 0 || id === null ? null : known(id).id),
    make: (name, at) => makeGroup(w, name, at), remove: (g) => dropGroup(w, g), move: (ids, group) => moveGroup(w, ids, group), rename: (g, name) => renameGroupTo(w, g, name),
  };
}

/** A journal line of a group put back; the revert is journaled too. */
function revertGroup(g, id, before) {
  if (before === null) return g.remove(g.known(id));
  const there = g.s.one.get(id);
  if (there !== undefined) return g.rename(there, before.name);
  const free = g.taken(before.name) === undefined ? before.name : `${before.name} (${id})`;
  g.make(free, id);
  return g.move(Array.isArray(before.icons) ? before.icons : [], id);
}

/** A move put back: each icon goes to the group it was in; a group that is gone is Ungrouped. */
function revertMove(g, before) {
  const back = new Map();
  for (const [icon, was] of Object.entries(before?.from ?? {})) {
    const to = Number.isInteger(was) && was > 0 && g.s.one.get(was) !== undefined ? was : null;
    back.set(to, [...(back.get(to) ?? []), icon]);
  }
  for (const [to, ids] of back) g.move(ids, to);
}

/** Undo (`back`) and Redo of a removed group or a move, by its journal line. Answers the icons whose group it changed. */
function stepLine(g, e, back) {
  const known = e !== null && e.before !== null && (e.kind === "group-move" || (e.kind === "group" && Array.isArray(e.before.icons)));
  if (!known) throw new Error("that change is not in the journal (any more)");
  const id = Number(e.id), ids = e.kind === "group" ? e.before.icons : Object.keys(e.before.from ?? {});
  if (e.kind === "group") { if (back) revertGroup(g, id, e.before); else g.remove(g.known(id)); }
  else if (back) revertMove(g, e.before);
  else g.move(ids, g.target(id));
  return { ids: ids.filter((icon) => g.s.has.get(icon) !== undefined) };
}

/** What the library answers and writes about groups (db.mjs joins it). */
export function createGroups(ctx) {
  const g = groupCore(ctx), { s, kept, step } = g;
  return {
    listGroups() {
      const rows = s.counts.all(), inGroups = rows.reduce((n, r) => n + r.n, 0);
      return [{ id: 0, name: UNGROUPED, count: s.total.get().n - inGroups, createdAt: null, updatedAt: null },
        ...rows.map((r) => ({ id: r.id, name: r.name, count: r.n, createdAt: r.created_at, updatedAt: r.updated_at }))];
    },
    createGroup: ({ name }) => step(() => g.make(cleanName(name, g.taken))),
    renameGroup: ({ id, name }) => step(() => { const at = g.known(id); return g.rename(at, cleanName(name, g.taken, at.id)); }),
    removeGroup: ({ id }) => step(() => g.remove(g.known(id))),
    moveToGroup: ({ ids, group }) => step(() => g.move(Array.isArray(ids) ? ids : [], g.target(group))),
    stepGroups: ({ seq, back }) => step(() => stepLine(g, ctx.journal.entry(seq), back !== false)),
    revertGroup: (e) => (e.kind === "group" ? revertGroup(g, Number(e.id), e.before) : revertMove(g, e.before)),
    /** `,"groupId":…,"group":"…"` of a listed icon. */
    textOf(iconId) {
      const id = g.groupOf(iconId), name = id === null ? undefined : kept.names().get(id);
      return name === undefined ? `,"groupId":0,"group":${q(UNGROUPED)}` : `,"groupId":${id},"group":${q(name)}`;
    },
    /** The group of an icon as its whole document says it (null = Ungrouped). */
    of: g.groupOf,
    /**
     * A new icon of a style goes where its base icon is (user, 2026-12-30), any other is Ungrouped — or, when it comes back (an Undo
     * says its group, 0 = Ungrouped), in the group it was in, if that is still there.
     */
    placeNew(iconId, groupId) {
      const want = Number.isInteger(groupId) ? groupId : baseGroupOf(s, iconId);
      const to = want !== null && want > 0 && s.one.get(want) !== undefined ? want : null;
      if (to === null) s.out.run(iconId); else s.put.run(iconId, to);
      kept.changed("icon groups");
    },
  };
}
