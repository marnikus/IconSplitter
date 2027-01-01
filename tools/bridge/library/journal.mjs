// tools/bridge/library/journal.mjs — every write to the library database can be
// undone (2026-12-18, user: "history should work smooth with SQLite, able to
// undo any operation that was written"; docs/current/sor/library-db.md).
//
// For each item a write REALLY changed, the journal keeps what the item was
// before and what it became, as the same objects the API takes (`put` shape):
//   kind 'icon' | 'template' | 'artboard' | 'package', id, before (null = it did
//   not exist), after (null = it was removed). The next entry's "before" is this
//   one's "after", so since 2026-12-26 `after` keeps only the item's name.
// `revert(seq)` writes the entry's "before" back through the ordinary writers —
// so the revert is itself journaled and can be reverted (redo), and derived
// data (an artboard's usage) follows by itself. A save that changes nothing
// leaves no entry. The newest JOURNAL_KEEP entries are kept, and as many of the
// newest removals however many changes came after them (2027-01-01): a tool that
// fills hundreds of sheets, or the app making finished files by itself, would
// else take away the Undo of what the user declined an hour before.
//
// The app's own Undo / Redo does not need this table: it restores the app's
// state and sends that state again. The journal is the database's own safety
// net — it works whatever wrote the change, and after a restart.

export const JOURNAL_KEEP = 2000;
/** Saves of one store within this time are one line (`trackMerged`), and only its newest lines stay: they are large. */
const MERGE_MS = 10 * 60_000;
const MERGED_KEEP = 10;

export const JOURNAL_TABLE = `
CREATE TABLE IF NOT EXISTS changes (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL,
  before_json TEXT, after_json TEXT);
CREATE INDEX IF NOT EXISTS changes_removed ON changes (seq) WHERE after_json IS NULL;
`;
/** The entries that are still kept. The removals are found without reading the large rows. */
const KEPT = `(seq > (SELECT max(seq) FROM changes) - ${JOURNAL_KEEP} OR (after_json IS NULL
  AND seq >= coalesce((SELECT seq FROM changes INDEXED BY changes_removed WHERE after_json IS NULL ORDER BY seq DESC LIMIT 1 OFFSET ${JOURNAL_KEEP - 1}), 0)))`;

const opOf = (before, after) => (before === null ? "added" : after === null ? "removed" : "changed");

/** A writer that knows what it changed says so (`add`); `track` finds it out from the item's snapshots before and after. */
export function createJournal(db) {
  const add = db.prepare("INSERT INTO changes (at, kind, id, before_json, after_json, cause) VALUES (?, ?, ?, ?, ?, ?)");
  const prune = db.prepare(`DELETE FROM changes WHERE NOT ${KEPT}`);
  return {
    /** One changed item; answers its line's number. `before`: it was so, in `put` shape as JSON text (null = new); `name`: what it is called now (null = removed); `cause`: what it left with (leaving.mjs). */
    add(kind, id, { before, name, cause = null }) {
      return Number(add.run(new Date().toISOString(), kind, id, before, name === null ? null : JSON.stringify({ name }), cause).lastInsertRowid);
    },
    /** Takes the entries that are no longer kept out of the file. Large ones: done in a quiet moment, not within a save (db.mjs). */
    trim: () => { prune.run(); },
    /** `snapshot(id)` answers the item in `put` shape, or null. Call inside the write's own transaction. */
    track(kind, ids, snapshot, write) {
      const before = new Map(ids.map((id) => [id, snapshot(id)]));
      const out = write();
      const at = new Date().toISOString();
      for (const id of ids) {
        const was = before.get(id), now = snapshot(id);
        const a = was === null ? null : JSON.stringify(was), b = now === null ? null : JSON.stringify(now);
        if (a === b) continue;
        add.run(at, kind, id, a, b, null);
      }
      return out;
    },
    /** Like `track`, for a store saved again and again: a line of the last minutes grows instead of a new one each time. */
    trackMerged(kind, ids, snapshot, write) {
      const before = new Map(ids.map((id) => [id, snapshot(id)]));
      write();
      for (const id of ids) {
        const was = before.get(id), now = snapshot(id);
        const a = was === null ? null : JSON.stringify(was), b = now === null ? null : JSON.stringify(now);
        if (a === b) continue;
        const last = db.prepare("SELECT seq, at FROM changes WHERE kind = ? AND id = ? ORDER BY seq DESC LIMIT 1").get(kind, id);
        if (last !== undefined && Date.now() - Date.parse(last.at) < MERGE_MS) db.prepare("UPDATE changes SET after_json = ? WHERE seq = ?").run(b, last.seq);
        else add.run(new Date().toISOString(), kind, id, a, b, null);
        db.prepare("DELETE FROM changes WHERE kind = ? AND id = ? AND seq NOT IN (SELECT seq FROM changes WHERE kind = ? AND id = ? ORDER BY seq DESC LIMIT ?)").run(kind, id, kind, id, MERGED_KEEP);
      }
    },
    list({ limit = 200 } = {}) {
      const n = Math.max(1, Math.min(Number.isInteger(limit) ? limit : 200, JOURNAL_KEEP * 2));
      // the item's own name for the history window: an icon's label, a template's / artboard's name, a package's file stem
      const named = "coalesce(json_extract(coalesce(after_json, before_json), '$.label'), json_extract(coalesce(after_json, before_json), '$.name'), json_extract(coalesce(after_json, before_json), '$.stem'), '')";
      return db.prepare(`SELECT seq, at, kind, id, ${named} AS name, before_json IS NULL AS no_before, after_json IS NULL AS no_after FROM changes
        WHERE ${KEPT} ORDER BY seq DESC LIMIT ?`).all(n)
        .map((r) => ({ seq: r.seq, at: r.at, kind: r.kind, id: r.id, name: typeof r.name === "string" ? r.name : "", op: opOf(r.no_before === 1 ? null : 1, r.no_after === 1 ? null : 1) }));
    },
    /** Of these ids the items whose last change was their removal, as they were before it (2026-12-26); `cause`: only if they left so. */
    removed(kind, ids, cause = null) {
      const wanted = new Set(ids), get = db.prepare(`SELECT before_json FROM changes WHERE seq = ? AND after_json IS NULL AND before_json IS NOT NULL${cause === null ? "" : ` AND cause = '${cause}'`}`);
      const last = db.prepare("SELECT id, max(seq) AS seq FROM changes WHERE kind = ? GROUP BY id").all(kind).filter((r) => wanted.has(r.id));
      return last.flatMap((r) => { const was = get.get(r.seq); return was === undefined ? [] : [JSON.parse(was.before_json)]; });
    },
    /** The entry's kind, id and "before" (parsed), or null when it is not kept (any more). */
    entry(seq) {
      const row = db.prepare(`SELECT kind, id, before_json FROM changes WHERE seq = ? AND ${KEPT}`).get(Number.isInteger(seq) ? seq : -1);
      return row === undefined ? null : { kind: row.kind, id: row.id, before: row.before_json === null ? null : JSON.parse(row.before_json) };
    },
  };
}
