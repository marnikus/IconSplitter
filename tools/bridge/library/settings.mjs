// tools/bridge/library/settings.mjs — the export settings of a record, kept once (2026-12-26, docs/current/sor/library-db-speed.md).
// A record is ~30 KB, 23 of them its settings — with the user's data 868 packages had two different ones. A list and an
// icon's own copy of the record name them ({ same, fingerprint }); the texts are in `record_settings`. A package's row in
// `packages` still has its whole record.
import { createHash } from "node:crypto";

export const SETTINGS_TABLE = "CREATE TABLE IF NOT EXISTS record_settings (hash TEXT PRIMARY KEY, json TEXT NOT NULL);";
/** Shorter ones are not worth a name. */
const WORTH = 400;

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
export const isNamed = (s) => isObject(s) && typeof s.same === "string";

export function createSettings(db) {
  const put = db.prepare("INSERT OR IGNORE INTO record_settings (hash, json) VALUES (?, ?)");
  const get = db.prepare("SELECT json FROM record_settings WHERE hash = ?");
  /** text → hash of those that are surely stored. */
  const stored = new Map();
  const nameOf = (json) => {
    const had = stored.get(json);
    if (had !== undefined) return had;
    const hash = createHash("sha256").update(json).digest("hex").slice(0, 24);
    put.run(hash, json);
    stored.set(json, hash);
    return hash;
  };
  return {
    /** The record with its settings named instead of written out; a record without such settings stays as it is. */
    slim(record) {
      if (!isObject(record) || !isObject(record.settings) || isNamed(record.settings)) return record;
      const json = JSON.stringify(record.settings);
      if (json.length < WORTH) return record;
      return { ...record, settings: { same: nameOf(json), ...(typeof record.settings.fingerprint === "string" ? { fingerprint: record.settings.fingerprint } : {}) } };
    },
    /** The whole record again. */
    whole(record) {
      const json = isObject(record) && isNamed(record.settings) ? get.get(record.settings.same)?.json : undefined;
      return json === undefined ? record : { ...record, settings: JSON.parse(json) };
    },
    /** `"hash":{…}` of every kept one. */
    texts: () => db.prepare("SELECT hash, json FROM record_settings").all().map((r) => `${JSON.stringify(r.hash)}:${r.json}`),
    /** A write was taken back: what it stored may be gone. */
    forget: () => stored.clear(),
  };
}
