// tools/bridge/library/leaving.mjs — what leaves the database with an icon, and comes back with it (2026-12-28,
// docs/current/sor/library-icon-leaves.md; user: "if I remove an icon or decline it, the single artboard that includes only
// this icon should be removed from the DB as well. If a sheet contains only removed and declined icons it should be removed
// also"). An icon takes along its own finished files, and every sheet that has no other icon left in its cells, with that
// sheet's files. Any other sheet stays and waits until the empty cell is filled. Since 2027-01-01 it does not matter why the
// icon left ("automatically remove artboard if no icons left on this artboard"); before, "needs review" took nothing along
// and the app asked about the files. All of it is one step, and in the journal; what went along is marked there
// (`cause`), so an icon that is approved again brings back exactly that, and nothing the user removed by hand.
import { idsOf } from "./memory.mjs";

/** `removed_icons.declined`: 1 = the user said no (said on the sheet's row); `changes.cause`: 'icon' = it left with one. */
export const LEAVING_COLUMNS = [["removed_icons", "declined", "INTEGER NOT NULL DEFAULT 0"], ["changes", "cause", "TEXT"]];
/** The journal's rows are large: these few are found without reading them. */
export const LEAVING_INDEX = "CREATE INDEX IF NOT EXISTS changes_with_icon ON changes (kind, id) WHERE cause = 'icon';";

const WITH_ICON = "icon";
/** The sheets with this icon in a cell; `empty`: every icon in their cells was taken out. One the database never had may still come: it counts as there. */
const SHEETS_OF = `SELECT a.id, a.name, NOT EXISTS (SELECT 1 FROM artboard_cells o WHERE o.artboard_id = a.id AND o.cell >= 0
    AND o.icon_id NOT IN (SELECT icon_id FROM removed_icons)) AS empty
  FROM artboards a WHERE a.id IN (SELECT artboard_id FROM artboard_cells WHERE icon_id = ? AND cell >= 0) ORDER BY a.rowid`;

export function createLeaving({ db, journal, step, icons, packages, sheets, aliases }) {
  const decline = db.prepare("UPDATE removed_icons SET declined = 1 WHERE icon_id = ?"), sheetsOf = db.prepare(SHEETS_OF);
  const wentAlong = db.prepare("SELECT DISTINCT id FROM changes WHERE kind = 'artboard' AND cause = 'icon'");
  /** A decision on another copy of an icon is one on the icon (aliases.mjs). */
  const iconsOf = (ids) => [...new Set((idsOf(ids) ?? []).map(aliases.iconOf))];
  const hasTemplate = db.prepare("SELECT 1 FROM templates WHERE id = ?"), hasIcon = db.prepare("SELECT 1 FROM icons WHERE id = ?");
  const hasSheet = db.prepare("SELECT 1 FROM artboards WHERE id = ?"), hasFiles = db.prepare("SELECT 1 FROM packages WHERE id = ?");
  /** What is there did not leave last, though the history may have lost that it came again: it stays as it is (2027-01-01). */
  const away = (ids, has) => ids.filter((id) => has.get(id) === undefined);

  /** The sheets these icons were on: the empty ones and the others, each once. */
  const touched = (ids) => {
    const all = new Map(ids.flatMap((id) => sheetsOf.all(id)).map((s) => [s.id, s]));
    const some = (empty) => [...all.values()].filter((s) => s.empty === empty).map(({ id, name }) => ({ id, name }));
    return { artboards: some(1), waiting: some(0) };
  };
  const leave = (ids, declined) => {
    const removed = ids.reduce((n, id) => n + icons.removeOne(id), 0);
    for (const id of declined) decline.run(id);
    const { artboards, waiting } = touched(ids);
    for (const { id } of artboards) sheets.artboards.removeOne(id, WITH_ICON);
    return { removed, packages: [...ids, ...artboards.map((a) => a.id)].filter((id) => packages.removeOne(id, WITH_ICON)), artboards, waiting };
  };
  /** Sheets that left with one of these icons, as they were — if an icon of theirs is there again, and their template still is. */
  const sheetsWith = (ids) => {
    const wanted = new Set(ids), went = away(wentAlong.all().map((r) => r.id), hasSheet);
    return went.length === 0 ? [] : journal.removed("artboard", went, WITH_ICON)
      .filter((a) => (a.json.placedIds ?? []).some((id) => wanted.has(id) && hasIcon.get(id) !== undefined) && hasTemplate.get(a.templateId) !== undefined);
  };
  return {
    /** Icons leave, with all that shows only them; `declined`: those of them the user refused. Answers how many were there and what went along. */
    takeOut({ ids, declined = [] }) {
      const no = new Set(iconsOf(declined)), all = iconsOf(ids);
      return step(() => leave(all, all.filter((id) => no.has(id))));
    },
    /** Icons and packages whose last change was their removal come back as they were, and the sheets that left with these icons; journaled like any write. */
    restoreRemoved({ icons: iconIds = [], packages: packageIds = [] }) {
      const own = iconsOf(iconIds), files = iconsOf(packageIds), backIcons = journal.removed("icon", away(own, hasIcon));
      if (backIcons.length > 0) icons.putIcons(backIcons);
      const backSheets = sheetsWith([...own, ...files]), went = backSheets.map((a) => a.id);
      if (went.length > 0) sheets.artboards.put({ items: backSheets });
      const backFiles = [...journal.removed("package", away(files, hasFiles)), ...journal.removed("package", away(went, hasFiles), WITH_ICON)];
      if (backFiles.length > 0) packages.putPackages({ items: backFiles });
      return { icons: backIcons.map((i) => i.id), packages: backFiles.map((p) => p.id), artboards: went };
    },
  };
}
