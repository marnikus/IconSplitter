// decide.ts — a decision made on 🗄 Database (2026-12-28, docs/current/sor/database-without-folders.md; user: "in DB mode it
// does not use any folder any more"). The database holds approved icons, so ✕ takes an icon out of it and ✓ brings back
// the one that was taken out — also Undo and Redo. No folder and no JSON file is looked for. A declined icon takes its
// finished files and the sheets that have no other icon with it, and brings them back (iconleaves.ts); one that is only not
// approved now ("needs review") leaves alone, and the app asks about its files (filelinks.ts).
import { listIcons, removeIcons, restoreRemoved } from "../lib/library/client";
import { log } from "../log/logstore";
import type { SvgReviewRec } from "../svg/reviewundo";
import { loadBridgeConfig } from "../upload/configstore";
import { newsWithSheets, sheetNewsOf, type SheetNews } from "./iconleaves";
import { announceLibraryChanged } from "./news";
import { packagesRemoved, packagesSaved } from "./packagenotes";

/** Which decisions the database has now; `reason`: why it does not have the others. */
export interface Decided { done: ReadonlySet<string>; reason: string | null }

const LOST = "the database does not have this icon's drawing any more — approve it on 📁 Folders";

export interface Gone { removed: number; failed: string | null; sheets: SheetNews | null }
/** Takes the icons that are no longer approved out of the database, the declined ones with all that shows only them. */
export async function removeGone(recs: readonly SvgReviewRec[], base: string): Promise<Gone> {
  if (recs.length === 0) return { removed: 0, failed: null, sheets: null };
  const cut = await removeIcons(recs.map((r) => r.id), recs.filter((r) => r.review === "declined").map((r) => r.id), base);
  if (!cut.ok) return { removed: 0, failed: cut.reason, sheets: null };
  packagesRemoved(cut.value.packages ?? []);
  return { removed: recs.length, failed: null, sheets: sheetNewsOf(cut.value) };
}

/** What came back: icons, finished files, and the sheets that had left with these icons. */
export interface Back { icons: string[]; packages: string[]; sheets: string[]; reason: string | null }
const NONE_BACK: Back = { icons: [], packages: [], sheets: [], reason: null };
/** What was taken out comes back as it was: these icons, the finished files of `packages`, and the sheets of both. */
export async function restore(icons: readonly string[], packages: readonly string[], base: string): Promise<Back> {
  if (packages.length === 0) return NONE_BACK;
  const got = await restoreRemoved(icons, packages, base);
  if (!got.ok) return { ...NONE_BACK, reason: got.reason };
  const { icons: back = [], packages: files = [], artboards = [] } = got.value;
  packagesSaved(files);
  return { icons: back, packages: files, sheets: artboards, reason: null };
}

/** The approved ones: those that are there already need nothing, the others come back. */
async function approve(ids: readonly string[], base: string): Promise<{ done: string[]; back: Back; reason: string | null }> {
  if (ids.length === 0) return { done: [], back: NONE_BACK, reason: null };
  const had = await listIcons(base, ids);
  if (!had.ok) return { done: [], back: NONE_BACK, reason: had.reason };
  const there = new Set(had.value.icons.map((i) => i.id)), away = ids.filter((id) => !there.has(id));
  const back = await restore(away, away, base), now = new Set([...there, ...back.icons, ...back.packages]), done = ids.filter((id) => now.has(id));
  return { done, back, reason: back.reason ?? (done.length < ids.length ? LOST : null) };
}

/** Never throws; everybody who shows the database's icons is told once. */
export async function decideInDatabase(recs: readonly SvgReviewRec[]): Promise<Decided> {
  const base = loadBridgeConfig().url, gone = recs.filter((r) => r.review !== "approved");
  const cut = await removeGone(gone, base), out = cut.removed === 0 ? [] : gone.map((r) => r.id);
  const { done, back, reason } = await approve(recs.filter((r) => r.review === "approved").map((r) => r.id), base);
  if (out.length + back.icons.length + back.sheets.length > 0) announceLibraryChanged({ saved: back.icons, removed: out, ...newsWithSheets(cut.sheets, back.sheets) });
  const why = cut.failed ?? reason;
  if (why !== null) log({ level: "error", feature: "library", action: "decision-refused", detail: `The database did not take a decision — ${why}` });
  else log({ feature: "library", action: "decision", detail: `Database: ${out.length} icon(s) taken out, ${back.icons.length} brought back` });
  return { done: new Set([...out, ...done]), reason: why };
}
