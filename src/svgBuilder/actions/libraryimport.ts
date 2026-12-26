// actions/libraryimport.ts — "🗄 Import approved to database" (2026-12-18,
// docs/current/sor/library-db.md; user: "import all approved icons and sheets
// and templates"). The scanned folder's approved icons go to the helper-owned
// database — each with its SVG code, its words, its whole pair / export / index
// documents and its usage — then every template and artboard. The folder is
// only read; an icon already in the database is replaced by this newer copy.
// A counted bar runs while it reads and sends (RULE 28); one message says what
// was saved, what could not be read, and why it stopped when it did.
import { beginFileLoad, type FileLoad } from "../../lib/fileload";
import { markRunning } from "../../lib/runbusy";
import { readTextAt, type DirHandleLike } from "../../lib/fs";
import { libraryStatus, putArtboards, putIcons, putTemplates, type LibraryIcon } from "../../lib/library/client";
import { importBatches, libraryArtboardOf, libraryIconOf, libraryTemplateOf } from "../../lib/library/importplan";
import type { BuilderIconAsset } from "../../lib/svgBuilder/types";
import { exportDirOf } from "../../lib/upload/export";
import { openFolder } from "../../state/folderscan";
import { loadBridgeConfig } from "../../upload/configstore";
import { announceLibraryChanged } from "../../library/approvalsync";
import type { BuilderActionContext, BuilderActions } from "../actiontypes";

type Get = () => BuilderActionContext;

export function libraryImportActions(get: Get): Pick<BuilderActions, "importToLibrary"> {
  return { importToLibrary: () => { void importToLibrary(get); } };
}

const dirOf = (path: string): string => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");

/** A JSON file as its document; null when it is not there or not JSON. */
async function docAt(root: DirHandleLike, path: string): Promise<unknown> {
  try {
    const text = await readTextAt(root, path);
    return text === null ? null : JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** One icon with everything read for it; null when its SVG cannot be read (counted, never sent empty). */
async function iconFor(ctx: BuilderActionContext, root: DirHandleLike, asset: BuilderIconAsset): Promise<LibraryIcon | null> {
  const svg = await ctx.repository?.readSvg(asset.id).catch(() => null) ?? null;
  if (svg === null || svg === "") return null;
  const [pair, exportRecord] = await Promise.all([docAt(root, asset.metaPath), docAt(root, `${exportDirOf(dirOf(asset.svgPath))}/export.json`)]);
  return libraryIconOf(asset, { svg, root: root.name, pair, exportRecord, index: ctx.index.get(asset.id) ?? null, usage: ctx.discovery?.usage.get(asset.id) });
}

interface Tally { saved: number; unread: number; stopped: string | null }

async function sendIcons(ctx: BuilderActionContext, root: DirHandleLike, at: { base: string; load: FileLoad }): Promise<Tally> {
  const tally: Tally = { saved: 0, unread: 0, stopped: null };
  for (const batch of importBatches(ctx.assets)) {
    const read = await Promise.all(batch.map((asset) => iconFor(ctx, root, asset)));
    const icons = read.filter((i): i is LibraryIcon => i !== null);
    tally.unread += read.length - icons.length;
    const out = icons.length === 0 ? null : await putIcons(icons, at.base);
    if (out !== null && !out.ok) { tally.stopped = out.reason; return tally; }
    tally.saved += out?.value.saved ?? 0;
    at.load.settle(batch.length);
  }
  return tally;
}

const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Templates, then artboards; the reason when the helper refused either. */
async function sendSheets(ctx: BuilderActionContext, base: string): Promise<string | null> {
  const t = await putTemplates(ctx.model.templates.map(libraryTemplateOf), [], base);
  if (!t.ok) return t.reason;
  const a = await putArtboards(ctx.model.artboards.map(libraryArtboardOf), [], base);
  return a.ok ? null : a.reason;
}

async function importToLibrary(get: Get): Promise<void> {
  const ctx = get();
  const root = ctx.model.root;
  if (root === null || ctx.repository === null || ctx.discovery === null) return ctx.say("Open a folder and wait for its scan — the import takes the approved icons it found", true);
  const base = loadBridgeConfig().url;
  const status = await libraryStatus(base);
  if (!status.available) return ctx.say(`Database not available — ${status.reason ?? "unknown reason"}`, true);
  const load = beginFileLoad("builder", "Importing approved icons into the database", { total: ctx.assets.length });
  let tally: Tally;
  markRunning("library-import", true); // no reload and no other database meanwhile (library/switchdb.ts)
  const folder = await openFolder(root); // the repository reads the SVG code from it too (`nowReading`)
  try { tally = await sendIcons(ctx, folder.from, { base, load }); } finally { folder.close(); load.end(); markRunning("library-import", false); }
  announceLibraryChanged(); // the rows of Generate SVG say what is in the database
  if (tally.stopped !== null) return get().say(`Import stopped after ${count(tally.saved, "icon")} — ${tally.stopped}`, true);
  const refused = await sendSheets(get(), base);
  if (refused !== null) return get().say(`${count(tally.saved, "icon")} saved, but the templates and artboards were not — ${refused}`, true);
  const m = get().model;
  const unread = tally.unread > 0 ? ` · ${count(tally.unread, "icon")} could not be read and were left out` : "";
  get().say(`Database: ${count(tally.saved, "icon")}, ${count(m.templates.length, "template")}, ${count(m.artboards.length, "artboard")} saved${unread}`, tally.unread > 0);
}
