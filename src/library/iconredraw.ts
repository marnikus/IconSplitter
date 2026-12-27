// iconredraw.ts — an icon edited on a sheet of the database is saved there (2026-12-27, docs/current/sor/library-icon-edit.md;
// user: "the only way it saves an icon in the SVG builder: the user edits the icon in the sheet and saves it. Then it will
// be re-saved in the DB and it tells the user about it"). The database gets the new drawing itself, under the icon's own id:
// no folder has to be open. The icon's file is written too when an open folder has it with the very drawing that was
// edited; any other file stays as it is. Everybody who shows the icon is told, so its sheets and their files follow.
import { readTextAt, type DirHandleLike } from "../lib/fs";
import { iconSvgs, redrawIcon } from "../lib/library/client";
import { log } from "../log/logstore";
import { writeSvgMarkup } from "../svg/svgedit";
import { loadBridgeConfig } from "../upload/configstore";
import { announceLibraryChanged } from "./approvalsync";
import { openFolders } from "./findicons";

export interface EditedIcon { id: string; label: string; svgPath: string }

/** The open folder whose file at the icon's place is the drawing the database had until now. */
async function folderOf(svgPath: string, before: string): Promise<DirHandleLike | null> {
  for (const { root } of svgPath === "" ? [] : (await openFolders()).folders) {
    if (await readTextAt(root, svgPath).catch(() => null) === before) return root;
  }
  return null;
}

/** The file never decides whether the edit is saved: the database has it by now. */
async function writeFileToo(icon: EditedIcon, before: string, markup: string): Promise<void> {
  const root = await folderOf(icon.svgPath, before).catch(() => null);
  const written = root !== null && await writeSvgMarkup(root, icon.svgPath, markup).then(() => true, () => false);
  log({ feature: "library", action: "icon-redrawn", detail: `${icon.label}: the edited drawing is in the database${written ? " and in its file" : "; no open folder has its file, so none was changed"}` });
}

/** Null when it is saved, else why not. */
export async function saveEditedIcon(icon: EditedIcon, markup: string): Promise<string | null> {
  const base = loadBridgeConfig().url, had = await iconSvgs([icon.id], base);
  if (!had.ok) return had.reason;
  const before = had.value.svgs[icon.id];
  if (before === undefined) return "the database does not have this icon any more";
  const out = await redrawIcon({ id: icon.id, svg: markup, fingerprint: `${markup.length}:${Date.now()}` }, base);
  if (!out.ok) return out.reason;
  await writeFileToo(icon, before, markup);
  announceLibraryChanged({ saved: [icon.id], removed: [] });
  return null;
}
