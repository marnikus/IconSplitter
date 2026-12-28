// tools/bridge/library/folders.mjs — the folder an icon was taken from, as a label (schema 10, 2026-12-28,
// docs/current/sor/library-db-folder-label.md; user: "keep it as label from the folder it was taken and added to the DB. In
// DB mode it does not use any folder any more"). `icons.folder` is a word to filter by: nothing is opened with it, and it
// stays when the folder is gone. The app says the folder with a save. When it knows only its name (a browser tells no
// more), or for the icons of an older database, the kept lists of JSON files (files.mjs) say where an icon's pair file is
// — or was: a list in the database, not the disk.
import { text, undoc } from "./values.mjs";

/** The app's own output folder in a folder of icons: no place of its own. */
const OUTPUT = "_split_output";
const isFull = (folder) => /^([A-Za-z]:|\\\\|\/)/.test(folder);
const parts = (folder) => folder.split(/[\\/]/);
const leafOf = (folder) => parts(folder).pop() ?? "";
const bare = (folder) => text(folder).trim().replace(/[\\/]+$/, "");
/** `D:\icons\batch 7\_split_output\` → `D:\icons\batch 7`. */
const labelOf = (folder) => { const at = bare(folder); return leafOf(at) === OUTPUT ? at.slice(0, -OUTPUT.length).replace(/[\\/]+$/, "") : at; };

/** Made after the older columns are there. */
export const FOLDER_COLUMNS = [["icons", "folder", "TEXT NOT NULL DEFAULT ''"]];

/** `files`: the kept lists of the same database. */
export function createFolders(db, files) {
  const had = db.prepare("SELECT source_path, folder FROM icons WHERE id = ?");
  /** The folder whose list has this pair file; when two have it, the one with this name. */
  const listed = (metaPath, name) => {
    if (metaPath === "") return "";
    const rel = metaPath.startsWith(`${OUTPUT}/`) ? metaPath.slice(OUTPUT.length + 1) : metaPath;
    const roots = files.roots().filter((root) => files.has(root, rel) || files.has(root, `${OUTPUT}/${rel}`));
    return labelOf(roots.find((root) => leafOf(root) === name || leafOf(labelOf(root)) === name) ?? roots[0] ?? "");
  };
  return {
    /** The label of an icon that is saved (`i`: as the app sends it). */
    of(i) {
      const told = bare(i.folder);
      if (isFull(told)) return labelOf(told);
      const old = had.get(i.id), name = labelOf(told), stays = old !== undefined && old.folder !== "" && old.source_path === text(i.sourcePath);
      if (stays && (name === "" || leafOf(old.folder) === name)) return old.folder;
      return listed(text(i.asset?.metaPath), name === "" ? told : name) || name;
    },
    /** The icons without a label that the lists know of now. Answers their ids; when they were saved stays as it is. */
    fill() {
      const put = db.prepare("UPDATE icons SET folder = ? WHERE id = ?");
      return db.prepare("SELECT id, asset_json FROM icons WHERE folder = ''").all().flatMap(({ id, asset_json }) => {
        const folder = listed(text(undoc(asset_json)?.metaPath), "");
        if (folder !== "") put.run(folder, id);
        return folder === "" ? [] : [id];
      });
    },
  };
}
