// tools/bridge/library/state.mjs — everything the app saves, in the database (2026-12-24,
// docs/current/sor/state-database.md; user: "everything we save we save in database now, nothing in the browser").
// Table `documents`: one row per store of the app (settings, presets, histories, page states), its text whole.
//
// Every change of a row gets the next number (`rev`), so a window asks only for what is new to it (`since`), and a
// save says which copy it rests on (`base`): when another window or browser saved meanwhile, nothing is overwritten —
// the answer carries what is there now (`conflicts`) and the app decides (join, or save again knowingly). A removed
// store stays as an empty text, or other windows would never hear of it.
//
// A page's own states change all the time and leave no line in the history window; the upload records do — many saves
// within ten minutes are one line, and only the newest lines of each are kept: they are large.

/** The app's own store names; anything else is refused, so nothing foreign ends up here. */
const KEY = /^(iconSplitter\.[A-Za-z0-9._-]{1,120}|batch-prefs-v1)$/;
const JOURNALED = new Set(["iconSplitter.stockUpload.batches.v1", "iconSplitter.stockUpload.history.v1", "iconSplitter.stockUpload.factories.v1"]);

export const STATE_TABLES = `
CREATE TABLE IF NOT EXISTS documents (key TEXT PRIMARY KEY, text TEXT NOT NULL, updated_at TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS aside (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, note TEXT NOT NULL, json TEXT NOT NULL);
`;

function checkItem(raw) {
  if (raw === null || typeof raw !== "object" || typeof raw.key !== "string" || !KEY.test(raw.key)) throw new Error("a document needs one of the app's own store keys");
  if (typeof raw.text !== "string") throw new Error(`document ${raw.key}: its text is missing`);
  return raw;
}

/** What the older route takes: JSON only. */
function checkDocument(raw) {
  const item = checkItem(raw);
  try { JSON.parse(item.text); } catch { throw new Error(`document ${item.key}: its text is not valid JSON`); }
  return item;
}

const docOf = (r) => ({ text: r.text, rev: r.rev, at: r.updated_at });

/** `inOneStep(work)`: all of it or nothing. */
export function createState(db, journal, inOneStep) {
  const row = db.prepare("SELECT key, text, rev, updated_at FROM documents WHERE key = ?");
  const top = db.prepare("SELECT coalesce(max(rev), 0) AS rev FROM documents");
  const write = db.prepare(`INSERT INTO documents (key, text, updated_at, rev) VALUES (?, ?, ?, ?)
    ON CONFLICT (key) DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at, rev = excluded.rev`);
  const snap = (key) => { const r = row.get(key); return r === undefined || r.text === "" ? null : { key: r.key, text: r.text }; };
  const save = (key, text) => { const rev = top.get().rev + 1; write.run(key, text, new Date().toISOString(), rev); return rev; };

  /** One store of a save: its number, or what is there instead. */
  const putOne = (item) => {
    const now = row.get(item.key);
    if (now !== undefined && now.text === item.text) return { rev: now.rev };
    if (Number.isInteger(item.base) && now !== undefined && now.rev > item.base) return { conflict: docOf(now) };
    return { rev: save(item.key, item.text) };
  };

  return {
    put(items) {
      const list = items.map(checkItem);
      return inOneStep(() => {
        const out = { before: top.get().rev, rev: 0, saved: {}, conflicts: {} };
        journal.trackMerged("document", list.map((i) => i.key).filter((k) => JOURNALED.has(k)), snap, () => {
          for (const item of list) {
            const got = putOne(item);
            if (got.conflict === undefined) out.saved[item.key] = got.rev; else out.conflicts[item.key] = got.conflict;
          }
        });
        out.rev = top.get().rev;
        return out;
      });
    },
    get(since = 0) {
      const docs = {};
      for (const r of db.prepare("SELECT key, text, rev, updated_at FROM documents WHERE rev > ? OR ? <= 0").all(since, since)) docs[r.key] = docOf(r);
      return { rev: top.get().rev, docs };
    },
    /** Kept, never read by the app: a second browser's own copy of what the database already had differently. */
    aside(note, items) {
      const list = items.map(checkItem).map(({ key, text }) => ({ key, text }));
      db.prepare("INSERT INTO aside (at, note, json) VALUES (?, ?, ?)").run(new Date().toISOString(), String(note).slice(0, 300), JSON.stringify(list));
      return list.length;
    },
    count: () => db.prepare("SELECT count(*) AS n FROM documents WHERE text <> ''").get().n,
    // the routes of the version before, and the history window's Revert
    putDocuments(items, remove = []) {
      const list = items.map(checkDocument), gone = remove.filter((k) => typeof k === "string");
      return inOneStep(() => journal.track("document", [...list.map((d) => d.key), ...gone], snap, () => {
        for (const d of list) if (row.get(d.key)?.text !== d.text) save(d.key, d.text);
        for (const key of gone) if (snap(key) !== null) save(key, "");
        return list.length;
      }));
    },
    getDocuments(keys) {
      const out = {};
      for (const key of keys) { const r = typeof key === "string" ? snap(key) : null; if (r !== null) out[key] = r.text; }
      return out;
    },
  };
}
