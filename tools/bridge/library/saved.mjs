// tools/bridge/library/saved.mjs — which icons and which finished files (packages) the database has, briefly (2026-12-25,
// docs/current/sor/library-db-note.md, library-save-to-db.md). The rows of SVG to upload and the SVG builder say "✓ In DB", "Not in DB" or
// "↻ Changed"; a record is ~30 KB with its prompt and answer, so only what it was made from is answered. A package's
// words are kept in memory until it is saved again; reading 870 records takes ~120 ms, once. The files themselves are never
// read for it (an artboard has 1 MB of them): the time, which is behind them in the row, comes from its index.

/** A row saved this short ago may be saved again in the same millisecond with the same time: it is read again. */
const FRESH_MS = 2000;

const PATHS = ["uploadName", "source.svgPath", "source.version", "source.fingerprint", "settings.fingerprint", "metadata.state", "metadata.fingerprint", "sheetState"]
  .map((p) => `'$.${p}'`).join(", ");

function briefOf(at, r) {
  const [name, svgPath, version, fingerprint, settings, state, metadata, sheetState] = JSON.parse(r.words);
  return { at, name, eps: r.eps === 1, source: { svgPath, version, fingerprint }, settings, metadata: state === null ? null : { state, fingerprint: metadata }, sheetState };
}

export function openSaved(db) {
  const known = new Map();
  const when = db.prepare("SELECT id, updated_at FROM packages ORDER BY id");
  const whenOne = db.prepare("SELECT id, updated_at FROM packages WHERE id = ?");
  const words = db.prepare(`SELECT typeof(eps_b64) <> 'null' AS eps, json_extract(record_json, ${PATHS}) AS words FROM packages WHERE id = ?`);
  const texts = db.prepare("SELECT json_extract(record_json, '$.metadata') AS block FROM packages WHERE id = ?");
  const brief = ({ id, updated_at: at }) => {
    const had = known.get(id);
    if (had !== undefined && had.at === at) return had;
    const now = briefOf(at, words.get(id));
    if (Date.now() - Date.parse(at) > FRESH_MS) known.set(id, now); else known.delete(id);
    return now;
  };
  const icons = "SELECT id, version, fingerprint, updated_at FROM icons", everyIcon = db.prepare(`${icons} ORDER BY id`), oneIcon = db.prepare(`${icons} WHERE id = ?`);
  const iconRows = (ids) => (ids === null ? everyIcon.all() : ids.filter((id) => typeof id === "string").map((id) => oneIcon.get(id)).filter((r) => r !== undefined));
  const rowsOf = (ids) => (ids === null ? when.all() : ids.filter((id) => typeof id === "string").map((id) => whenOne.get(id)).filter((r) => r !== undefined));
  return {
    /** id → [version, "size:time" of the SVG file it was saved from, when]; `ids` null = all. */
    savedIcons: (ids = null) => Object.fromEntries(iconRows(ids).map((r) => [r.id, [r.version, r.fingerprint, r.updated_at]])),
    /** id → what its files were made from and when they were saved; `ids` null = all. */
    savedPackages: (ids = null) => Object.fromEntries(rowsOf(ids).map((r) => [r.id, brief(r)])),
    /** id → the record's metadata block (title, keywords…) of those that have one. */
    packageTexts: (ids) => Object.fromEntries(rowsOf(ids).map((r) => [r.id, JSON.parse(texts.get(r.id).block ?? "null")]).filter(([, block]) => block !== null)),
  };
}
