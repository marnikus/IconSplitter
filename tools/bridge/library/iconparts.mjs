// tools/bridge/library/iconparts.mjs — one SVG version or AI picture of an icon, changed inside the database (schema 13,
// 2026-12-30, docs/current/sor/library-db-icon-parts.md; user: "exactly the same previews with selecting variants, the same
// functionality but inside the DB"). On 📁 Folders these are files that are moved and written over; here:
//   svg      a version is taken out (🗑). The one the icon shows gives its place to the version the page names
//   picture  an AI picture is taken out (🗑)
//   shown    another AI picture is the icon's AI source (`pair.imagePreferred`)
//   paste    another picture under the same name, for the icon and its styles
// Nothing is destroyed: what is taken out is only noted (`icon_parts_out`), a picture's bytes stay in the pictures file. So each
// change is one line of the journal ("icon-part") that Undo, Redo and Revert put back. The icon's row stays "saved at" as
// it was, but for the version that takes the place of the shown one: that is a new drawing, and sheets and files follow.
import { createHash } from "node:crypto";
import { q } from "./memory.mjs";
import { doc, undoc } from "./values.mjs";

/** The triggers: a version drawn anew, or a file that was imported with another content, is there again. */
export const ICON_PART_TABLES = `
CREATE TABLE IF NOT EXISTS icon_parts_out (icon_id TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (icon_id, kind, name)) WITHOUT ROWID;
CREATE TRIGGER IF NOT EXISTS icon_part_came_back AFTER INSERT ON icons BEGIN
  DELETE FROM icon_parts_out WHERE icon_id = NEW.id AND kind = 'svg' AND name = CAST(NEW.version AS TEXT); END;
CREATE TRIGGER IF NOT EXISTS icon_part_shown AFTER UPDATE OF version, svg ON icons BEGIN
  DELETE FROM icon_parts_out WHERE icon_id = NEW.id AND kind = 'svg' AND name = CAST(NEW.version AS TEXT); END;
CREATE TRIGGER IF NOT EXISTS icon_part_redrawn AFTER UPDATE OF svg ON icon_drawings WHEN OLD.svg IS NOT NEW.svg BEGIN
  DELETE FROM icon_parts_out WHERE icon_id = NEW.icon_id AND kind = 'svg' AND name = CAST(NEW.version AS TEXT); END;
CREATE TRIGGER IF NOT EXISTS icon_part_replaced AFTER UPDATE OF sha ON icon_pictures WHEN OLD.sha IS NOT NEW.sha BEGIN
  DELETE FROM icon_parts_out WHERE icon_id = NEW.icon_id AND kind = 'picture' AND name = NEW.path; END;
`;

export const ICON_PART = "icon-part";
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** The icon and its styles (`<id>~<style>`): on 📁 Folders they show one file. */
const FAMILY = "(icon_id = ?1 OR (icon_id > ?1 || '~' AND icon_id < ?1 || '~~'))";
const baseOf = (id) => id.split("~")[0];

const statementsOf = (db) => ({
  icon: db.prepare("SELECT id, label, version, pair_json FROM icons WHERE id = ?"),
  out: db.prepare("INSERT OR REPLACE INTO icon_parts_out (icon_id, kind, name, at) VALUES (?, ?, ?, ?)"),
  back: db.prepare("DELETE FROM icon_parts_out WHERE icon_id = ? AND kind = ? AND name = ?"),
  pair: db.prepare("UPDATE icons SET pair_json = ? WHERE id = ?"),
  picture: db.prepare("SELECT sha FROM icon_pictures WHERE icon_id = ? AND path = ?"),
  replace: db.prepare(`UPDATE icon_pictures SET sha = ?4 WHERE ${FAMILY} AND path = ?2 AND sha = ?3`),
});

/** What each change does, there (`on`) and back. `e`: { did, name, was, now }; for svg and picture `now` is what is shown in its place. */
const DO = {
  svg({ s, icons }, id, e, on) {
    const place = on ? e.now : Number(e.name);
    if (e.now !== null && icons.showOne({ id, version: place }) === 0) throw new Error("the database does not have that drawing (any more)");
    if (on) s.out.run(id, "svg", e.name, new Date().toISOString()); else s.back.run(id, "svg", e.name);
  },
  picture({ s }, id, e, on) {
    if (on) s.out.run(id, "picture", e.name, new Date().toISOString()); else s.back.run(id, "picture", e.name);
  },
  shown({ s }, id, e, on) { s.pair.run(doc({ ...undoc(s.icon.get(id).pair_json), imagePreferred: on ? e.now : e.was }), id); },
  paste({ s }, id, e, on) { s.replace.run(baseOf(id), e.name, on ? e.was : e.now, on ? e.now : e.was); },
};

/** The change `e` of an icon, or its way back; a line in the journal either way. Answers the icon and the line's number. */
function put(ctx, id, e, on) {
  const { s, journal, history } = ctx, icon = s.icon.get(id);
  if (icon === undefined) throw new Error("the database does not have this icon (any more)");
  DO[e.did](ctx, id, e, on === (e.back !== true));
  history.changed(id);
  return { id, seq: journal.add(ICON_PART, id, { before: q({ ...e, back: !on === (e.back !== true) }), name: icon.label }) };
}

/** The change a removal is: refused when the icon would show nothing. */
function removalOf(icon, { kind, name, show }) {
  if (kind === "picture") return { did: "picture", name: String(name), was: null, now: null };
  if (icon?.version !== Number(name)) return { did: "svg", name: String(name), was: null, now: null };
  if (!Number.isInteger(show)) throw new Error("this is the icon's only drawing — Decline or Remove takes the icon out");
  return { did: "svg", name: String(name), was: null, now: show };
}

/** The done picture of that number in the icon's record; null = the original. */
function pictureNumber(icon, version) {
  if (version === null) return null;
  const there = undoc(icon.pair_json)?.imageVersions?.some((v) => v?.version === version && v.status === "done");
  if (there !== true) throw new Error("the database does not have that picture (any more)");
  return version;
}

function pngOf(base64) {
  const bytes = Buffer.from(String(base64), "base64");
  if (bytes.length <= PNG.length || !bytes.subarray(0, PNG.length).equals(PNG)) throw new Error("only a PNG picture can be pasted here");
  return { bytes, sha: createHash("sha256").update(bytes).digest("hex") };
}

/** `ctx`: db, journal, history, step (db.mjs), icons (icons.mjs) and the pictures file (pictures.mjs). */
export function createIconParts(ctx) {
  const s = statementsOf(ctx.db), { step, journal, pictures } = ctx, w = { ...ctx, s };
  const known = (id) => { const icon = s.icon.get(String(id)); if (icon === undefined) throw new Error("the database does not have this icon (any more)"); return icon; };
  return {
    /** `kind` svg: `name` is the version, `show` the one shown in its place when it is the current one. `kind` picture: `name` is its path. */
    takeOutPart: ({ id, kind, name, show }) => step(() => { const icon = known(id); return put(w, icon.id, removalOf(icon, { kind, name, show }), true); }),
    /** The AI picture the icon is made from: a regenerated one by its number, null = the original. */
    choosePicture: ({ id, version }) => step(() => {
      const icon = known(id), now = pictureNumber(icon, version ?? null), was = undoc(icon.pair_json)?.imagePreferred ?? null;
      return was === now ? { id: icon.id, seq: null } : put(w, icon.id, { did: "shown", name: "", was, now }, true);
    }),
    /** Another picture in the place of the one the database keeps under `path`; `seq` null = it is the very same. */
    replacePicture({ id, path, base64 }) {
      const icon = known(id), had = s.picture.get(icon.id, String(path)), png = pngOf(base64);
      if (had === undefined) throw new Error("the database does not have this picture (any more)");
      if (had.sha === png.sha) return { id: icon.id, seq: null };
      if (!pictures.has(png.sha)) pictures.putAll([{ ...png, type: "image/png" }]);
      return step(() => put(w, icon.id, { did: "paste", name: String(path), was: had.sha, now: png.sha }, true));
    },
    /** Undo (`back`) and Redo of a change, by its journal line. */
    stepPart: ({ seq, back }) => step(() => {
      const e = journal.entry(seq);
      if (e?.kind !== ICON_PART) throw new Error("that change is not in the journal (any more)");
      return { id: put(w, e.id, e.before, back === false).id };
    }),
    /** A journal line put back (the history window); the revert is a line too. */
    revertPart: (e) => step(() => put(w, e.id, e.before, false)),
  };
}
