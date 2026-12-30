// SvgBuilderControls.tsx — the folder bar above the workspace (like the other
// tabs): Open folder, Rescan, scope copy, approved count, audit line and path.
// The indexing controls live in the header row (SvgBuilderHeader).
import { FolderPathRow, OpenFolderButton } from "../ui/FolderBar";
import DatabaseRow from "../ui/DatabaseRow";
import { FROM_DATABASE, READ_AGAIN } from "../ui/databasewords";
import RescanButton from "../ui/RescanButton";
import { useLibraryMode } from "../state/librarymode";
import MultiSelect from "../ui/MultiSelect";
import type { BuilderApi } from "./useSvgBuilder";

export default function SvgBuilderControls({ b }: { b: BuilderApi }) {
  const database = useLibraryMode() === "database"; // no folder is chosen or shown there (2026-12-28)
  return <section className="bld-folder" data-testid="builder-folder-widget" aria-label={database ? "Library database" : "Approved SVG folder"}>
    <div className="bld-folder-row">
      {!database && <OpenFolderButton testid="builder-open-folder" onClick={b.actions.openFolder} root={b.root} />}
      <RescanButton root={b.root} busy={null} signal={b.auditLine} onClick={b.actions.rescan} testid="builder-rescan" label={database ? READ_AGAIN : undefined} />
      <span className="v2-chip" data-testid="builder-scope-copy">{database ? FROM_DATABASE : "Approved SVGs only · all folders · read-only"}</span>
      <span className="v2-chip approved" data-testid="builder-approved-count"><strong>{b.assets.length}</strong> approved</span>
      <span className="bld-audit" data-testid="builder-audit">{b.auditLine}</span>
    </div>
    {database ? b.discovery !== null && <DatabaseRow items={b.assets.length} turn={b.libraryRepo} testid="builder-database-row" /> : <FolderPathRow root={b.root} testid="builder-folder-path" />}
    <IconMapRow b={b} />
  </section>;
}

/**
 * Where icon-map.json is (2026-11-13): every named icon → id, folder and files,
 * rewritten after each scan, so an AI can find an icon's folder by its name or id.
 */
function IconMapRow({ b }: { b: BuilderApi }) {
  const map = b.iconMap;
  if (map === null) return null;
  const copy = () => {
    void navigator.clipboard.writeText(map.path).then(() => b.actions.say("icon-map.json path copied"),
      () => b.actions.say("The clipboard refused the path — select it and copy it by hand", true));
  };
  return <div className={`bld-icon-map${map.error === null ? "" : " is-error"}`} data-testid="builder-icon-map"
    title="Every icon with an Icon Name, mapped to its id, folder, SVG, pair file, preview, export record, similarity index and usage count — rewritten after each scan">
    <span className="bld-icon-map-label">ICON MAP</span>
    <code data-testid="builder-icon-map-path">{map.path}</code>
    <span className="bld-icon-map-count" data-testid="builder-icon-map-count">{map.error ?? `${map.count} named icon(s) · name → id → folder`}</span>
    <button type="button" className="svg-btn tiny" data-testid="builder-icon-map-copy" onClick={copy}>Copy path</button>
  </div>;
}

/**
 * "Icons indexing": counts while idle; model download, then icon progress and
 * Cancel while running. Shown in the header row beside the sheet title (user,
 * 2026-11-13), no longer in the folder bar.
 */
export function IndexingControl({ b }: { b: BuilderApi }) {
  const run = b.indexing;
  const { indexed, pending } = b.indexStats;
  if (run === null) return <>
    <button type="button" className="svg-btn primary" data-testid="builder-index-start" disabled={b.assets.length === 0}
      title="Vectorise every approved icon (image + meaning) once; only new or changed icons are redone"
      onClick={b.actions.startIndexing}>◈ Icons indexing</button>
    <span className={`v2-chip${pending > 0 ? " pending" : " approved"}`} data-testid="builder-index-count">
      <strong>{indexed}</strong>/{b.assets.length} indexed{pending > 0 ? ` · ${pending} to do` : ""}</span>
  </>;
  return <>
    <span className="v2-chip pending" data-testid="builder-index-progress" aria-live="polite">{progressText(run)}</span>
    <button type="button" className="svg-btn danger" data-testid="builder-index-cancel" onClick={b.actions.cancelIndexing}>Cancel</button>
  </>;
}

/**
 * STYLES (2026-11-23): which icon styles may be in sheets — the shared checkbox
 * dropdown, beside Icons indexing. All styles, Line stroke and every style the
 * library has (Colored wiggle…); checked ones combine.
 */
export function StyleFilterControl({ b }: { b: BuilderApi }) {
  return <MultiSelect label="STYLES" testid="builder-style-filter" value={b.prefs.styles} options={b.styleOptions} onChange={b.actions.setStyleFilter} />;
}

/** 📁 Folders: register hand-added template / artboard folders (2026-11-16), now or after every scan, and copy them to the database. */
function FolderSheets({ b }: { b: BuilderApi }) {
  return <>
    <button type="button" className="svg-btn" data-testid="builder-register" disabled={b.root === null}
      title="Find template folders (template.json) and artboard folders (sheet.json / metadata.json) added or changed by hand under _artboard_sheets. Check templates first to read THEIR files and their artboards' files again, whatever changed"
      onClick={() => b.actions.registerSheets()}>🗂 Register templates and artboards</button>
    <button type="button" className="svg-btn" data-testid="builder-import-library" disabled={b.templates.length === 0}
      title="Copy the templates and artboards the database does not have yet into the database on this computer (the local helper keeps it). Icons are not saved here: an icon is saved when it is approved in Generate SVG on 🗄 Database, or when you edit it on a sheet there."
      onClick={b.actions.importToLibrary}>🗄 Import templates and artboards to database</button>
    <label className="v2-chip" title="Register them after every scan of the folder">
      <input type="checkbox" data-testid="builder-auto-register" checked={b.autoRegister} onChange={(e) => b.actions.setAutoRegister(e.target.checked)} /> Automatic register
    </label>
  </>;
}

/** What saves the sheets. On 🗄 Database they are in no folder (2026-12-26): nothing to register or to import there (2026-12-30). */
export function RegisterControl({ b }: { b: BuilderApi }) {
  const database = useLibraryMode() === "database";
  return <>
    {!database && <FolderSheets b={b} />}
    {/* Auto-save (2026-11-30; here beside Automatic register since 2026-12-01): edits saved by themselves, leaving never asks */}
    <label className="v2-chip" title="Template and artboard edits are saved by themselves after a short pause, and leaving them never asks Save / Discard — so ✓ Save and ↺ Reset show only for a moment. Undo still works.">
      <input type="checkbox" data-testid="builder-auto-save" checked={b.prefs.autoSave} onChange={(e) => b.actions.setAutoSave(e.target.checked)} /> Automatic save
    </label>
  </>;
}

function progressText(run: NonNullable<BuilderApi["indexing"]>): string {
  if (run.phase === "models") {
    const m = run.model;
    const mb = (n: number) => (n / 1048576).toFixed(0);
    return m === null || m.total === 0 ? "Loading AI models (first run downloads once)…" : `Loading AI models · ${m.file.split("/").pop()} ${mb(m.loaded)}/${mb(m.total)} MB`;
  }
  return `Indexing ${run.done}/${run.total}${run.failed > 0 ? ` · ${run.failed} failed` : ""}…`;
}
