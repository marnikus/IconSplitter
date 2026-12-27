// actions/libraryimport.ts — "🗄 Import templates and artboards to database"
// (2026-12-18, docs/current/sor/library-db.md). The sheets of 📁 Folders that the
// database does not have are copied into it; one it has stays as it is THERE: the
// database's sheets live their own life (2026-12-26, sheetworld.ts). Never an
// icon (2026-12-27; user: "in SVG builder we do not save icons! It only saves the
// artboards and temps"): an icon is saved where it is approved, in Generate SVG
// (library/approvalsync.ts), and here only when it is edited on a sheet
// (library/iconredraw.ts). No folder has to be open. One message says what was
// saved, and how many icons of the new artboards the database does not have.
import { libraryStatus, listArtboards, listTemplates, putArtboards, putTemplates, savedIcons } from "../../lib/library/client";
import { libraryArtboardOf, libraryTemplateOf } from "../../lib/library/importplan";
import { markRunning } from "../../lib/runbusy";
import { drawnIcons, type FinalArtboard } from "../../lib/svgBuilder/artboards";
import { announceLibraryChanged } from "../../library/approvalsync";
import { loadBridgeConfig } from "../../upload/configstore";
import type { BuilderActionContext, BuilderActions } from "../actiontypes";
import { listsFrom } from "./librarysource";

type Get = () => BuilderActionContext;

export function libraryImportActions(get: Get): Pick<BuilderActions, "importToLibrary"> {
  return { importToLibrary: () => { void importToLibrary(get); } };
}

const count = (n: number, word: string): string => `${n} ${word}${n === 1 ? "" : "s"}`;

interface Sheets { sent: [templates: number, artboards: number]; there: [templates: number, artboards: number]; added: readonly FinalArtboard[] }

/** The templates, then the artboards the database does not have; the reason when the helper refused. */
async function sendSheets({ model }: BuilderActionContext, base: string): Promise<Sheets | string> {
  const [hasT, hasA] = await Promise.all([listTemplates(base), listArtboards(base)]);
  if (!hasT.ok) return hasT.reason;
  if (!hasA.ok) return hasA.reason;
  const knownT = new Set(hasT.value.templates.map((t) => t.id)), knownA = new Set(hasA.value.artboards.map((a) => a.id));
  const templates = model.templates.filter((t) => !knownT.has(t.id)), added = model.artboards.filter((a) => !knownA.has(a.id));
  const t = await putTemplates(templates.map(libraryTemplateOf), [], base);
  if (!t.ok) return t.reason;
  const a = await putArtboards(added.map(libraryArtboardOf), [], base);
  if (!a.ok) return a.reason;
  return { sent: [templates.length, added.length], there: [model.templates.length - templates.length, model.artboards.length - added.length], added };
}

/** Icons of these artboards the database does not have; 0 when it does not say. It is asked for the artboards: there an icon may have another id (aliases.mjs). */
async function missingIcons(added: readonly FinalArtboard[], base: string): Promise<number> {
  const mine = new Set(added.map((a) => a.id)), lists = mine.size === 0 ? "nothing new" : await listsFrom(base);
  if (typeof lists === "string") return 0;
  const ids = [...new Set(lists.artboards.filter((a) => mine.has(a.id)).flatMap(drawnIcons))], got = await savedIcons(ids, base);
  return got.ok ? ids.filter((id) => !got.value.has(id)).length : 0;
}

/** "Database: 1 template, 2 artboards saved · 5 artboards in it already: they stay as they are there" */
function importLine({ sent, there }: Sheets, missing: number): string {
  const already = [...(there[1] > 0 ? [count(there[1], "artboard")] : []), ...(there[0] > 0 ? [count(there[0], "template")] : [])];
  return `Database: ${count(sent[0], "template")}, ${count(sent[1], "artboard")} saved`
    + (already.length > 0 ? ` · ${already.join(", ")} in it already: they stay as they are there` : "")
    + (missing > 0 ? ` · ${count(missing, "icon")} on them ${missing === 1 ? "is" : "are"} not in the database: approve ${missing === 1 ? "it" : "them"} in Generate SVG on 🗄 Database` : "");
}

async function importToLibrary(get: Get): Promise<void> {
  const base = loadBridgeConfig().url, status = await libraryStatus(base);
  if (!status.available) return get().say(`Database not available — ${status.reason ?? "unknown reason"}`, true);
  markRunning("library-import", true); // no reload and no other database meanwhile (library/switchdb.ts)
  try {
    const sheets = await sendSheets(get(), base);
    if (typeof sheets === "string") return get().say(`The templates and artboards were not saved — ${sheets}`, true);
    const missing = await missingIcons(sheets.added, base);
    announceLibraryChanged({ saved: [], removed: [] }); // the top bar counts again
    get().say(importLine(sheets, missing), missing > 0);
  } finally {
    markRunning("library-import", false);
  }
}
