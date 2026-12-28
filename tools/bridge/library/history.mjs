// tools/bridge/library/history.mjs — what Generate SVG needs of an icon beside its line in the list (2026-12-28,
// docs/current/sor/svg-from-database.md; user: "it completely works without any folder"): the pair document (its versions
// with their prompts, tokens and cost) without the AI pictures' history, which is about files, and the drawings the icon
// had before (`icon_versions`, links.mjs), the newest of each number other than the current one's.
import { answer, q } from "./memory.mjs";

const PAIRS = `SELECT i.id, i.version, json_remove(i.pair_json, '$.imageVersions') pair,
  (SELECT group_concat(v.version) FROM (SELECT version FROM icon_versions WHERE icon_id = i.id ORDER BY seq DESC) v) had FROM icons i`;

/** The numbers of the earlier drawings, each once, newest first. */
const earlier = (r) => [...new Set(String(r.had ?? "").split(",").filter((n) => n !== "").map(Number))].filter((n) => n !== r.version);

export function createHistory({ db, memory }) {
  const one = db.prepare(`${PAIRS} WHERE i.id = ?`), all = db.prepare(PAIRS);
  const drawn = db.prepare("SELECT version, svg FROM icon_versions WHERE icon_id = (SELECT id FROM icons WHERE id = ?) ORDER BY seq");
  const lineOf = (r) => `${q(r.id)}:{"pair":${r.pair ?? "null"},"earlier":[${earlier(r).join(",")}]}`;
  const lines = () => memory.get("icon pairs", () => new Map(all.all().map((r) => [r.id, lineOf(r)])));
  const some = (ids) => [...new Set(ids)].flatMap((id) => { const r = one.get(id); return r === undefined ? [] : [lineOf(r)]; });
  return {
    pairs: (ids) => (ids === null ? memory.get("icon pair list", () => answer("pairs", "map", [...lines().values()])) : answer("pairs", "map", some(ids))),
    drawings: (ids) => answer("drawings", "map", [...new Set(ids ?? [])].flatMap((id) => {
      const had = drawn.all(id);
      return had.length === 0 ? [] : [`${q(id)}:${q(Object.fromEntries(had.map((r) => [r.version, r.svg])))}`];
    })),
    /** An icon was written or taken out. */
    changed(id) {
      const kept = memory.peek("icon pairs");
      if (kept === undefined) return;
      const r = one.get(id);
      if (r === undefined) kept.delete(id); else kept.set(id, lineOf(r));
      memory.drop("icon pair list");
    },
  };
}
