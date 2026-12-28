// iconredraw.ts — an icon edited on a sheet of the database is saved there (2026-12-27, docs/current/sor/library-icon-edit.md;
// user: "the only way it saves an icon in the SVG builder: the user edits the icon in the sheet and saves it. Then it will
// be re-saved in the DB and it tells the user about it"). The database gets the new drawing under the icon's own id. No
// folder is looked for and no file is written (2026-12-28, database-without-folders.md). Everybody who shows the icon is
// told, so its sheets and their files follow.
import { redrawIcon } from "../lib/library/client";
import { log } from "../log/logstore";
import { loadBridgeConfig } from "../upload/configstore";
import { announceLibraryChanged } from "./news";

export interface EditedIcon { id: string; label: string; svgPath: string }

/** Null when it is saved, else why not. */
export async function saveEditedIcon(icon: EditedIcon, markup: string): Promise<string | null> {
  const out = await redrawIcon({ id: icon.id, svg: markup, fingerprint: `${markup.length}:${Date.now()}` }, loadBridgeConfig().url);
  if (!out.ok) return out.reason;
  if (out.value.saved === 0) return "the database does not have this icon any more";
  log({ feature: "library", action: "icon-redrawn", detail: `${icon.label}: the edited drawing is in the database` });
  announceLibraryChanged({ saved: [icon.id], removed: [] });
  return null;
}
