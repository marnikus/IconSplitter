// tools/bridge/library/history.mjs — what Generate SVG needs of an icon beside its line in the list (2026-12-28,
// docs/current/sor/svg-from-database.md; user: "it completely works without any folder"): the pair document (its versions
// with their prompts, tokens and cost), the drawings the icon had before (`icon_versions`, links.mjs) and those taken from
// its files (`icon_drawings`, iconfiles.mjs), the newest of each number other than the current one's. The AI pictures'
// history is in the document only when the database has its pictures (`icon_pictures`, 2026-12-30): `pictures` names them.
// What the user took out (🗑, iconparts.mjs) is in neither list.
import { answer, q } from "./memory.mjs";

const PAIRS = `SELECT i.id, i.version,
  CASE WHEN EXISTS (SELECT 1 FROM icon_pictures p WHERE p.icon_id = i.id) THEN i.pair_json ELSE json_remove(i.pair_json, '$.imageVersions') END pair,
  (SELECT group_concat(v.version) FROM (SELECT version FROM icon_versions WHERE icon_id = i.id ORDER BY seq DESC) v) had,
  (SELECT group_concat(d.version) FROM (SELECT version FROM icon_drawings WHERE icon_id = i.id ORDER BY version DESC) d) taken,
  (SELECT group_concat(o.name) FROM icon_parts_out o WHERE o.icon_id = i.id AND o.kind = 'svg') out,
  (SELECT json_group_array(p.path) FROM icon_pictures p WHERE p.icon_id = i.id
    AND NOT EXISTS (SELECT 1 FROM icon_parts_out o WHERE o.icon_id = i.id AND o.kind = 'picture' AND o.name = p.path)) pictures FROM icons i`;

/** The drawings of an icon: those taken from its files first, so the database's own drawing of the same number wins. */
const DRAWN = `SELECT version, svg FROM (SELECT version, svg, 0 o, 0 seq FROM icon_drawings WHERE icon_id = (SELECT id FROM icons WHERE id = ?1)
  UNION ALL SELECT version, svg, 1 o, seq FROM icon_versions WHERE icon_id = (SELECT id FROM icons WHERE id = ?1)) ORDER BY o, seq`;

const numbers = (list) => String(list ?? "").split(",").filter((n) => n !== "").map(Number);
/** The numbers of the earlier drawings, each once, newest first. */
const earlier = (r) => { const out = new Set([r.version, ...numbers(r.out)]); return [...new Set([...numbers(r.had), ...numbers(r.taken)])].filter((n) => !out.has(n)); };
const picturesOf = (r) => (r.pictures === null || r.pictures === "[]" ? "" : `,"pictures":${r.pictures}`);

export function createHistory({ db, memory }) {
  const one = db.prepare(`${PAIRS} WHERE i.id = ?`), all = db.prepare(PAIRS);
  const drawn = db.prepare(DRAWN);
  const lineOf = (r) => `${q(r.id)}:{"pair":${r.pair ?? "null"},"earlier":[${earlier(r).join(",")}]${picturesOf(r)}}`;
  const lines = () => memory.get("icon pairs", () => new Map(all.all().map((r) => [r.id, lineOf(r)])));
  const some = (ids) => [...new Set(ids)].flatMap((id) => { const r = one.get(id); return r === undefined ? [] : [lineOf(r)]; });
  return {
    pairs: (ids) => (ids === null ? memory.get("icon pair list", () => answer("pairs", "map", [...lines().values()])) : answer("pairs", "map", some(ids))),
    drawings: (ids) => answer("drawings", "map", [...new Set(ids ?? [])].flatMap((id) => {
      const had = drawn.all(String(id));
      return had.length === 0 ? [] : [`${q(id)}:${q(Object.fromEntries(had.map((r) => [r.version, r.svg])))}`];
    })),
    /** An icon was written or taken out, or its files were imported. */
    changed(id) {
      const kept = memory.peek("icon pairs");
      if (kept === undefined) return;
      const r = one.get(id);
      if (r === undefined) kept.delete(id); else kept.set(id, lineOf(r));
      memory.drop("icon pair list");
    },
  };
}
