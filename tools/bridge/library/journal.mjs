// tools/bridge/library/journal.mjs — every write to the library database can be
// undone (2026-12-18, user: "history should work smooth with SQLite, able to
// undo any operation that was written"; docs/current/sor/library-db.md).
//
// For each item a write REALLY changed, the journal keeps what the item was
// before and what it became, as the same objects the API takes (`put` shape):
//   kind 'icon' | 'template' | 'artboard', id, before (null = it did not exist),
//   after (null = it was removed).
// `revert(seq)` writes the entry's "before" back through the ordinary writers —
// so the revert is itself journaled and can be reverted (redo), and derived
// data (an artboard's usage) follows by itself. A save that changes nothing
// leaves no entry. Only the newest JOURNAL_KEEP entries are kept.
//
// The app's own Undo / Redo does not need this table: it restores the app's
// state and sends that state again. The journal is the database's own safety
// net — it works whatever wrote the change, and after a restart.

export const JOURNAL_KEEP = 2000;

export const JOURNAL_TABLE = `
CREATE TABLE IF NOT EXISTS changes (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL,
  before_json TEXT, after_json TEXT);
`;

const opOf = (before, after) => (before === null ? "added" : after === null ? "removed" : "changed");

/** Writes run through `track`: the item's snapshot before, the write, its snapshot after — one entry when they differ. */
export function createJournal(db) {
  const add = db.prepare("INSERT INTO changes (at, kind, id, before_json, after_json) VALUES (?, ?, ?, ?, ?)");
  const prune = db.prepare("DELETE FROM changes WHERE seq <= (SELECT max(seq) FROM changes) - ?");
  return {
    /** `snapshot(id)` answers the item in `put` shape, or null. Call inside the write's own transaction. */
    track(kind, ids, snapshot, write) {
      const before = new Map(ids.map((id) => [id, snapshot(id)]));
      const out = write();
      const at = new Date().toISOString();
      let logged = false;
      for (const id of ids) {
        const was = before.get(id), now = snapshot(id);
        const a = was === null ? null : JSON.stringify(was), b = now === null ? null : JSON.stringify(now);
        if (a === b) continue;
        add.run(at, kind, id, a, b);
        logged = true;
      }
      if (logged) prune.run(JOURNAL_KEEP);
      return out;
    },
    list({ limit = 200 } = {}) {
      const n = Math.max(1, Math.min(Number.isInteger(limit) ? limit : 200, JOURNAL_KEEP * 2));
      // the item's own name for the history window: an icon's label, a template's / artboard's name, a package's file stem
      const named = "coalesce(json_extract(coalesce(after_json, before_json), '$.label'), json_extract(coalesce(after_json, before_json), '$.name'), json_extract(coalesce(after_json, before_json), '$.stem'), '')";
      return db.prepare(`SELECT seq, at, kind, id, ${named} AS name, before_json IS NULL AS no_before, after_json IS NULL AS no_after FROM changes ORDER BY seq DESC LIMIT ?`).all(n)
        .map((r) => ({ seq: r.seq, at: r.at, kind: r.kind, id: r.id, name: typeof r.name === "string" ? r.name : "", op: opOf(r.no_before === 1 ? null : 1, r.no_after === 1 ? null : 1) }));
    },
    /** The entry's kind, id and "before" (parsed), or null when it is not kept (any more). */
    entry(seq) {
      const row = db.prepare("SELECT kind, id, before_json FROM changes WHERE seq = ?").get(Number.isInteger(seq) ? seq : -1);
      return row === undefined ? null : { kind: row.kind, id: row.id, before: row.before_json === null ? null : JSON.parse(row.before_json) };
    },
  };
}
