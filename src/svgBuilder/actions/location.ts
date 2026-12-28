// actions/location.ts — 📂 Location (2026-11-16): show the folder of what the
// stage edits — the open artboard's folder (else its template's), or the edited
// template's — in Windows Explorer. The browser cannot open Explorer, so the local
// helper does it (POST /open-folder, tools/bridge/openfolder.mjs). Without the
// helper, or without the folder's full path, the path is copied instead and the
// toast says why.
import type { BuilderActionContext, BuilderActions } from "../actiontypes";
import { revealPath } from "../../ui/locate";
import { probePath } from "../../lib/fs";
import { boundRootPathInfo } from "../../lib/knownroots";
import { homeRootOf, isCombinedRoot, memberHolding } from "../../lib/combinedroot";
import { seedArtboardFolder } from "./sheetexport";
import { onDatabase } from "../sheetworld";
import { ensureSheetsParent, SHEETS_IN_DATABASE, sheetsRoot, sheetsRootPath } from "./sheetsroot";
import { writeTemplateFolder } from "./templatefolder";

/** The folder's full path: the opened folder's captured path + the relative `_artboard_sheets/…` folder. */
export function explorerPathOf(rootPath: string, rel: string): string {
  const windows = /^[A-Za-z]:|^\\\\/.test(rootPath);
  const sep = windows ? "\\" : "/";
  const base = rootPath.replace(/[\\/]+$/, "");
  return `${base}${sep}${windows ? rel.replace(/\//g, "\\") : rel}`;
}

/** The relative folder of what the stage edits, or null when it has none yet. */
function locationOf(ctx: BuilderActionContext): string | null {
  const m = ctx.model;
  const artboard = m.artboards.find((a) => a.id === m.editingArtboardId);
  const templateId = artboard?.templateId ?? m.editingTemplateId;
  const template = m.templates.find((t) => t.id === templateId);
  return artboard?.folder ?? template?.folder ?? null;
}

/**
 * Its folder on disk, made now when missing (2026-11-16): an artboard's (its
 * template's folder first), else the edited template's — no save needed first.
 */
async function ensureLocation(get: () => BuilderActionContext): Promise<string | null> {
  const m = get().model;
  const root = sheetsRoot(get());
  if (root === null) return null;
  const artboardId = m.editingArtboardId;
  const templateId = m.artboards.find((a) => a.id === artboardId)?.templateId ?? m.editingTemplateId;
  const template = m.templates.find((t) => t.id === templateId);
  if (template === undefined) return null;
  const there = template.folder != null && await probePath(root, template.folder).catch(() => null) !== null;
  // the folders made are answered directly — the store may not show them yet (2026-11-16)
  const tplDir = there ? template.folder ?? null : await writeTemplateFolder(get, template);
  return artboardId !== null ? await seedArtboardFolder(get, artboardId) : tplDir;
}

/** The shared Location (ui/locate.ts): the full path copied and opened in Explorer through the helper. */
async function openLocation(get: () => BuilderActionContext): Promise<void> {
  if (onDatabase()) return get().say(SHEETS_IN_DATABASE);
  if (!(await ensureSheetsParent(get()))) return;
  const made = await ensureLocation(get);
  const ctx = get();
  const rel = made ?? locationOf(ctx);
  if (rel === null) return ctx.say(ctx.model.root === null ? "Open the folder first — sheets are saved inside it" : "Its folder could not be made — see the message before this one", true);
  // combined folders (2026-12-01): the full path of the member folder that really holds this sheet folder
  const sheets = sheetsRoot(ctx, true);
  const home = sheets === null ? null : await homeRootOf(sheets, rel);
  const root = home !== null && home !== sheets ? boundRootPathInfo(home).path : sheetsRootPath(ctx);
  await revealPath({ folder: root === "" ? rel : explorerPathOf(root, rel), say: ctx.say });
}

/** An icon's SVG file and its folder (2026-11-30): full paths when the opened folder's path is known, else relative. */
export function iconPlaceOf(rootPath: string, svgPath: string): { folder: string; file: string } {
  const at = svgPath.lastIndexOf("/");
  const dir = at < 0 ? "" : svgPath.slice(0, at);
  if (rootPath === "") return { folder: dir, file: svgPath };
  return { folder: dir === "" ? rootPath.replace(/[\\/]+$/, "") : explorerPathOf(rootPath, dir), file: explorerPathOf(rootPath, svgPath) };
}

/** 📂 on an icon of the artboard: its SVG file shown in its folder in Explorer (path copied too). */
async function openIconLocation(ctx: BuilderActionContext, id: string): Promise<void> {
  const asset = ctx.assets.find((a) => a.id === id);
  if (ctx.model.libraryRepo !== null) return ctx.say("On 🗄 Database an icon has no file in a folder");
  if (asset === undefined) return ctx.say("That icon is no longer in the library", true);
  // combined folders (2026-11-30): the path of the member folder that holds this icon
  const home = ctx.model.root === null ? null : isCombinedRoot(ctx.model.root) ? await memberHolding(ctx.model.root, asset.svgPath) : ctx.model.root;
  await revealPath({ ...iconPlaceOf(boundRootPathInfo(home).path, asset.svgPath), say: ctx.say });
}

export function locationActions(get: () => BuilderActionContext): Pick<BuilderActions, "openLocation" | "openIconLocation"> {
  return { openLocation: () => { void openLocation(get); }, openIconLocation: (id) => { void openIconLocation(get(), id); } };
}
