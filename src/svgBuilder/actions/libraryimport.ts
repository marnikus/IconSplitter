// actions/libraryimport.ts — "🗄 Import approved to database" (2026-12-18,
// docs/current/sor/library-db.md; user: "import all approved icons and sheets
// and templates"). The scanned folder's approved icons go to the helper-owned
// database — each with its SVG code, its words, its whole pair / export / index
// documents and its usage — then every template and artboard. The folder is
// only read; an icon already in the database is replaced by this newer copy —
// but not one it has from its own folder already (tools/bridge/library/aliases.mjs),
// and a template or artboard it has stays as it is THERE: the database's sheets
// live their own life (2026-12-26, sheetworld.ts).
// A counted bar runs while it reads and sends (RULE 28); one message says what
// was saved, what could not be read, and why it stopped when it did.
import { beginFileLoad, type FileLoad } from "../../lib/fileload";
import { markRunning } from "../../lib/runbusy";
import { readTextAt, type DirHandleLike } from "../../lib/fs";
import { libraryStatus, listArtboards, listTemplates, putArtboards, putIcons, putTemplates, type LibraryIcon } from "../../lib/library/client";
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

/** `there`: icons the database has already, from the folder they were made in. */
interface Tally { saved: number; there: number; unread: number; stopped: string | null }

async function sendIcons(ctx: BuilderActionContext, root: DirHandleLike, at: { base: string; load: FileLoad }): Promise<Tally> {
  const tally: Tally = { saved: 0, there: 0, unread: 0, stopped: null };
  for (const batch of importBatches(ctx.assets)) {
    const read = await Promise.all(batch.map((asset) => iconFor(ctx, root, asset)));
    const icons = read.filter((i): i is LibraryIcon => i !== null);
    tally.unread += read.length - icons.length;
    const out = icons.length === 0 ? null : await putIcons(icons, at.base);
    if (out !== null && !out.ok) { tally.stopped = out.reason; return tally; }
    const saved = out?.value.saved ?? 0;
    tally.saved += saved;
    tally.there += Math.max(0, icons.length - saved);
    at.load.settle(batch.length);
  }
  return tally;
}

const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

interface Sheets { sent: [templates: number, artboards: number]; there: [templates: number, artboards: number] }

/** The templates, then the artboards the database does not have; the reason when the helper refused. */
async function sendSheets({ model }: BuilderActionContext, base: string): Promise<Sheets | string> {
  const [hasT, hasA] = await Promise.all([listTemplates(base), listArtboards(base)]);
  if (!hasT.ok) return hasT.reason;
  if (!hasA.ok) return hasA.reason;
  const knownT = new Set(hasT.value.templates.map((t) => t.id)), knownA = new Set(hasA.value.artboards.map((a) => a.id));
  const templates = model.templates.filter((t) => !knownT.has(t.id)), artboards = model.artboards.filter((a) => !knownA.has(a.id));
  const t = await putTemplates(templates.map(libraryTemplateOf), [], base);
  if (!t.ok) return t.reason;
  const a = await putArtboards(artboards.map(libraryArtboardOf), [], base);
  if (!a.ok) return a.reason;
  return { sent: [templates.length, artboards.length], there: [model.templates.length - templates.length, model.artboards.length - artboards.length] };
}

/** "Database: 3 icons, 1 template, 2 artboards saved · 5 artboards are there already and stay as they are there" */
function importLine(tally: Tally, { sent, there }: Sheets): string {
  const already = [...(there[1] > 0 ? [count(there[1], "artboard")] : []), ...(there[0] > 0 ? [count(there[0], "template")] : []), ...(tally.there > 0 ? [count(tally.there, "icon")] : [])];
  return `Database: ${count(tally.saved, "icon")}, ${count(sent[0], "template")}, ${count(sent[1], "artboard")} saved`
    + (already.length > 0 ? ` · ${already.join(", ")} in it already: they stay as they are there` : "")
    + (tally.unread > 0 ? ` · ${count(tally.unread, "icon")} could not be read and were left out` : "");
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
  const sheets = await sendSheets(get(), base);
  if (typeof sheets === "string") return get().say(`${count(tally.saved, "icon")} saved, but the templates and artboards were not — ${sheets}`, true);
  get().say(importLine(tally, sheets), tally.unread > 0);
}
