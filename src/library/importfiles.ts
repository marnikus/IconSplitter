// importfiles.ts — "⇪ Import versions + AI sources" of Generate SVG on 🗄 Database (2026-12-30,
// docs/current/sor/library-db-icon-files.md; user: "import to DB also all SVG versions and AI sources … store it in BD fully
// without folders support"). The helper reads each icon's files from the folder it was taken from
// (tools/bridge/library/iconfiles.mjs); the page sends the icons a few at a time, so the bar moves, Cancel stops before the next
// batch, and a refusal ends the run with its reason. Nothing is approved, added or changed: only files of icons already there.
import { importIconFiles, type IconFilesImport } from "../lib/library/iconhistory";
import { loadBridgeConfig } from "../upload/configstore";

/** Icons per request: an icon has up to a few MB of pictures. */
export const IMPORT_BATCH = 10;

export interface ImportRun { done: number; total: number; sum: IconFilesImport; error: string | null; cancelled: boolean }

const emptySum = (): IconFilesImport => ({ icons: 0, notInDatabase: 0, drawings: 0, pictures: 0, kept: 0, missing: 0 });

function added(sum: IconFilesImport, got: IconFilesImport): IconFilesImport {
  return {
    icons: sum.icons + got.icons, notInDatabase: sum.notInDatabase + got.notInDatabase, drawings: sum.drawings + got.drawings,
    pictures: sum.pictures + got.pictures, kept: sum.kept + got.kept, missing: sum.missing + got.missing,
  };
}

/** The files of these icons into the database; `onBatch` after every batch. `ask`: tests answer in place of the helper. */
export async function importFilesOf(ids: readonly string[], o: { signal: AbortSignal; onBatch: (run: ImportRun) => void; ask?: typeof importIconFiles }): Promise<ImportRun> {
  const ask = o.ask ?? importIconFiles, base = loadBridgeConfig().url;
  let run: ImportRun = { done: 0, total: ids.length, sum: emptySum(), error: null, cancelled: false };
  for (let at = 0; at < ids.length; at += IMPORT_BATCH) {
    if (o.signal.aborted) return { ...run, cancelled: true };
    const batch = ids.slice(at, at + IMPORT_BATCH), got = await ask(batch, base);
    if (!got.ok) return { ...run, error: got.reason };
    run = { ...run, done: run.done + batch.length, sum: added(run.sum, got.value) };
    o.onBatch(run);
  }
  return run;
}

/** The outcome in words, for the bar that stays. */
export function importSummary(run: ImportRun): string {
  const { sum } = run, parts = [`${sum.drawings} SVG versions and ${sum.pictures} AI pictures taken`, `${sum.kept} already in the database`];
  if (sum.missing > 0) parts.push(`${sum.missing} named files not found in the folders`);
  if (sum.notInDatabase > 0) parts.push(`${sum.notInDatabase} icons no longer in the database`);
  if (run.error !== null) parts.push(`stopped: ${run.error}`);
  return parts.join(" · ");
}
