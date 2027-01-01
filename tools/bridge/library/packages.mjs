// tools/bridge/library/packages.mjs — the finished files of the library database (out of db.mjs and saved.mjs 2026-12-26,
// docs/current/sor/library-db-packages.md, library-save-to-db.md, library-db-speed.md). `packages` has a package whole: its
// export record, SVG and EPS, never an image. `package_rows` has what is asked again and again, ready to be sent: `json`
// (the Upload tab's list, the record's settings named once, settings.mjs) and `brief` (what the files were made from).
import { packageIcons } from "./counts.mjs";
import { answer, byPlace, idsOf, q } from "./memory.mjs";
import { SHEET_FORMATS, sheetMark } from "./sheetmarks.mjs";
import { doc, orNull, text } from "./values.mjs";

export const PACKAGE_TABLES = `
CREATE TABLE IF NOT EXISTS packages (
  id TEXT PRIMARY KEY, kind TEXT NOT NULL, export_dir TEXT NOT NULL, stem TEXT NOT NULL,
  record_json TEXT NOT NULL, svg TEXT NOT NULL, eps_b64 TEXT, sheet_json TEXT, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS packages_when ON packages (id, updated_at);
CREATE TABLE IF NOT EXISTS package_rows (id TEXT PRIMARY KEY, place TEXT NOT NULL, at TEXT NOT NULL, json TEXT NOT NULL, brief TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS package_rows_when ON package_rows (id, at);
CREATE TRIGGER IF NOT EXISTS package_row_gone AFTER DELETE ON packages BEGIN DELETE FROM package_rows WHERE id = OLD.id; END;
`;

/** A package as `putPackages` takes it: its export record, SVG code and EPS (base64) — never an image. */
function checkPackage(raw) {
  if (raw === null || typeof raw !== "object" || typeof raw.id !== "string" || raw.id === "") throw new Error("a package needs an id");
  if (raw.record === null || typeof raw.record !== "object") throw new Error(`package ${raw.id}: its export record is missing`);
  if (typeof raw.svg !== "string" || !/<svg[\s>]/.test(raw.svg)) throw new Error(`package ${raw.id}: its SVG code is missing`);
  if (Object.keys(raw).some((k) => /jpe?g|png|raster|image/i.test(k))) throw new Error(`package ${raw.id}: images are not stored — only the SVG and the EPS`);
  return raw;
}

const COLUMNS = ["id", "kind", "export_dir", "stem", "record_json", "svg", "eps_b64", "sheet_json", "updated_at", "icon_count"];
const PUT = `INSERT INTO packages (${COLUMNS.join(", ")}) VALUES (${COLUMNS.map((c) => `$${c}`).join(", ")})
  ON CONFLICT (id) DO UPDATE SET ${COLUMNS.slice(1).map((c) => `${c} = excluded.${c}`).join(", ")}`;

const columnsOf = (p, record, now) => ({
  id: p.id, kind: p.kind === "sheet" ? "sheet" : "icon", export_dir: text(p.exportDir), stem: text(p.stem, p.id), record_json: JSON.stringify(record),
  svg: p.svg, eps_b64: orNull(p.epsBase64), sheet_json: doc(p.sheet), updated_at: now,
  icon_count: packageIcons(p.kind, p.sheet),
});

const at = (record, path) => path.split(".").reduce((v, key) => (v !== null && typeof v === "object" ? v[key] : undefined), record) ?? null;

/** What a package's files were made from: no prompt, no answer, no settings, no file. */
function briefOf(record, r) {
  const state = at(record, "metadata.state");
  return { at: r.updated_at, name: at(record, "uploadName"), eps: r.epsBytes > 0,
    source: { svgPath: at(record, "source.svgPath"), version: at(record, "source.version"), fingerprint: at(record, "source.fingerprint") },
    settings: at(record, "settings.fingerprint"), metadata: state === null ? null : { state, fingerprint: at(record, "metadata.fingerprint") }, sheetState: at(record, "sheetState") };
}

/** The two ready texts of a package; `r` also has its files' sizes. */
function textsOf(record, r, settings) {
  const json = `{"id":${q(r.id)},"kind":${q(r.kind)},"exportDir":${q(r.export_dir)},"stem":${q(r.stem)},"record":${q(settings.slim(record))},`
    + `"svgBytes":${r.svgBytes},"epsBytes":${r.epsBytes},"sheet":${r.sheet_json ?? "null"},"updatedAt":${q(r.updated_at)}}`;
  return { json, brief: `${q(r.id)}:${q(briefOf(record, r))}` };
}

const wholeOf = (r) => `{"id":${q(r.id)},"kind":${q(r.kind)},"exportDir":${q(r.export_dir)},"stem":${q(r.stem)},"record":${r.record_json},"svg":${q(r.svg)},"epsBase64":${q(r.eps_b64)},"sheet":${r.sheet_json ?? "null"}}`;

const sized = (r) => ({ ...r, svgBytes: Buffer.byteLength(r.svg), epsBytes: r.eps_b64 === null ? 0 : Buffer.byteLength(r.eps_b64, "base64") });

function createPackageTexts({ db, memory, settings, aliases }) {
  const SHEETS = `SELECT id, sheet_json, ${SHEET_FORMATS} AS formats FROM packages WHERE kind = 'sheet'`, sheets = db.prepare(SHEETS), sheet = db.prepare(`${SHEETS} AND id = ?`);
  const markOf = (r) => (r === undefined ? null : sheetMark(r.sheet_json, r.formats, aliases.iconOf));
  const marks = () => memory.get("sheet marks", () => new Map(sheets.all().map((r) => [r.id, markOf(r)])));
  /** A sheet's line says its mark too (sheetmarks.mjs); it is not kept in the file, for an icon may get another id. */
  const briefly = (r) => { const mark = marks().get(r.id) ?? null; return mark === null ? r.brief : `${r.brief.slice(0, -1)},"sheetMark":${q(mark)}}`; };
  const lines = () => memory.get("package lines", () => new Map(db.prepare("SELECT id, place, json, brief FROM package_rows").all().map((r) => [r.id, r])));
  const sorted = () => [...lines().values()].sort(byPlace);
  const kept = () => `,"settings":{${settings.texts().join(",")}}`;
  return {
    list: () => memory.get("package list", () => answer("packages", "list", sorted().map((r) => r.json), kept())),
    saved(ids) {
      if (ids === null) return memory.get("package saved", () => answer("packages", "map", [...lines().values()].map(briefly)));
      return answer("packages", "map", ids.flatMap((id) => { const hit = lines().get(id); return hit === undefined ? [] : [briefly(hit)]; }));
    },
    changed(id, line) {
      const had = memory.peek("package lines");
      if (line === null) had?.delete(id); else had?.set(id, line);
      memory.peek("sheet marks")?.set(id, markOf(sheet.get(id)));
      memory.drop("package list", "package saved", "file links");
    },
  };
}

export function createPackages({ db, memory, settings, journal, step, aliases }) {
  const get = db.prepare("SELECT * FROM packages WHERE id = ?"), put = db.prepare(PUT), drop = db.prepare("DELETE FROM packages WHERE id = ?");
  const putLine = db.prepare("INSERT OR REPLACE INTO package_rows (id, place, at, json, brief) VALUES (?, ?, ?, ?, ?)");
  const files = db.prepare("SELECT svg, eps_b64 FROM packages WHERE id = ?"), words = db.prepare("SELECT json_extract(record_json, '$.metadata') AS block FROM packages WHERE id = ?");
  const texts = createPackageTexts({ db, memory, settings, aliases });
  const line = (record, r) => {
    const { json, brief } = textsOf(record, r, settings);
    putLine.run(r.id, r.export_dir, r.updated_at, json, brief);
    return { id: r.id, place: r.export_dir, json, brief };
  };
  const putOne = ({ record, now }) => {
    const old = get.get(now.id);
    if (old !== undefined && COLUMNS.every((c) => old[c] === now[c] || c === "updated_at")) return;
    put.run(now);
    journal.add("package", now.id, { before: old === undefined ? null : wholeOf(old), name: now.stem });
    texts.changed(now.id, line(record, sized(now)));
  };
  /** false = it was not there. `cause`: what it leaves with (leaving.mjs). */
  const removeOne = (id, cause = null) => {
    const old = get.get(id);
    if (old === undefined) return false;
    drop.run(id);
    journal.add("package", id, { before: wholeOf(old), name: null, cause });
    texts.changed(id, null);
    return true;
  };
  return {
    texts,
    removeOne,
    catchUp() {
      for (const { id } of db.prepare("SELECT p.id FROM packages p LEFT JOIN package_rows r ON r.id = p.id WHERE r.at IS NOT p.updated_at").all()) {
        const r = get.get(id);
        line(JSON.parse(r.record_json), sized(r));
      }
      db.exec("DELETE FROM package_rows WHERE id NOT IN (SELECT id FROM packages)");
    },
    putPackages({ items = [], remove = [] }) {
      const now = new Date().toISOString();
      // a record is kept whole here, whoever sends it
      const list = items.map(checkPackage).map((p) => ({ p, record: settings.whole(p.record) })).map(({ p, record }) => ({ record, now: columnsOf(p, record, now) }));
      return step(() => { for (const item of list) putOne(item); for (const id of idsOf(remove) ?? []) removeOne(id); return list.length; });
    },
    packageFiles(id) {
      const r = files.get(text(id));
      return r === undefined ? null : { svg: r.svg, epsBase64: r.eps_b64 };
    },
    /** id → the record's metadata block (title, keywords…) of those that have one. */
    packageTexts: (ids) => Object.fromEntries((idsOf(ids) ?? []).map((id) => [id, JSON.parse(words.get(id)?.block ?? "null")]).filter(([, block]) => block !== null)),
  };
}
