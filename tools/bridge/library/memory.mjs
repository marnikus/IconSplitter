// tools/bridge/library/memory.mjs — answers kept ready in the helper's memory (2026-12-26, docs/current/sor/library-db-speed.md).
// The helper is the only writer of the database, so a list it has put together once is still true until it writes: the
// next question gets the same text again. A write changes only its own items' lines. Should another program have written
// (`PRAGMA data_version`), or a write have been taken back, everything is read again.
export function createMemory(db) {
  const version = db.prepare("PRAGMA data_version");
  const seen = () => version.get().data_version;
  const parts = new Map();
  let at = seen(), othersWrote = () => {};
  return {
    /** What to do when another program wrote to the file: its rows may lack their ready lines. */
    onOthers(fn) { othersWrote = fn; },
    /** Call before every read and write: is what is kept still the database's? */
    fresh() {
      const now = seen();
      if (now === at) return;
      at = now;
      parts.clear();
      othersWrote();
    },
    /** The named part; made once, then kept. */
    get(name, make) {
      if (!parts.has(name)) parts.set(name, make());
      return parts.get(name);
    },
    /** The named part if it is there already: a write keeps it true, but does not make it. */
    peek: (name) => parts.get(name),
    drop(...names) { for (const name of names) parts.delete(name); },
    forget: () => parts.clear(),
  };
}

const ENDS = { list: ["[", "]"], map: ["{", "}"] };

/** One whole answer as bytes: `{"ok":true,"<name>":[…]}` (or `{…}`), from ready texts; `more` = further members, ready too. */
export const answer = (name, kind, texts, more = "") => Buffer.from(`{"ok":true,"${name}":${ENDS[kind][0]}${texts.join(",")}${ENDS[kind][1]}${more}}`);

export const q = JSON.stringify;
/** Text ids of a request; null = all are asked for. */
export const idsOf = (ids) => (Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : null);
/** By place, then id — the order the database's own ORDER BY gives. */
export const byPlace = (a, b) => (a.place < b.place ? -1 : a.place > b.place ? 1 : a.id < b.id ? -1 : 1);
