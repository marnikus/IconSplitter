// SvgBuilderArtboards.tsx — the final artboards list under the templates
// (2026-11-13). Shows the artboards of the CHECKED templates (else of the active
// one), grouped by template. RULE 25 gestures, as in every other list: a plain
// click activates a row — and opens it on the stage — the checkbox / Ctrl / Shift
// check rows, Up/Down move, E/Q check; the bulk bar acts on the checked rows.
// Pictures (2026-12-15): PREVIEW slider = the shared 48–800 px zoom; hovering a
// small one floats the whole artboard beside it (ui/HoverPreview).
import { Fragment, memo, useEffect, useMemo, useState, type KeyboardEvent, type MouseEvent } from "react";
import { checkedInView, nextVisibleId, selectIntent } from "../lib/reviewselect";
import { drawnCells, iconsShown } from "../lib/svgBuilder/artboardcells";
import { artboardConfig, artboardPreviewSvg, type FinalArtboard } from "../lib/svgBuilder/artboards";
import { overrideCount } from "../lib/svgBuilder/lookoverrides";
import type { SheetTemplate } from "../lib/svgBuilder/templates";
import { isNativeListKeyTarget, isRowGestureClick } from "../ui/rowgesture";
import { artboardGroups, invalidArtboardCount, listedArtboardCount, visibleArtboards } from "./artboardview";
import SvgBuilderArtboardFilters from "./SvgBuilderArtboardFilters";
import SheetListSelection from "./SheetListSelection";
import { useListSaveProblem } from "./listsaved";
import UploadNameField from "../ui/UploadNameField";
import HoverPreview, { HOVER_LARGE, useHoverPreview } from "../ui/HoverPreview";
import LazyPreview, { LazyRow } from "../ui/LazyPreview";
import { wantPreview } from "./previewdemand";
import ZoomSliderBase from "../ui/ZoomSliderBase";
import { artboardWorkName } from "./actions/artboardrename";
import { useUploadNames } from "../upload/uploadnamestore";
import SvgBuilderRowMeta from "./SvgBuilderRowMeta";
import { pictureReady, picturesOf, useTextSubset } from "./textsubset";
import type { BuilderIconAsset } from "../lib/svgBuilder/types";
import ArtboardDbNote from "./ArtboardDbNote";
import { knowsDbState } from "./artboardchanged";
import { useLinksTurn } from "../library/filelinks";
import { useSavedPackages } from "../library/packagenotes";
import { DeletedIconNote } from "./SvgBuilderDeleted";
import type { BuilderApi } from "./useSvgBuilder";
import { addArtboardLabel } from "./SvgBuilderAddCount";
import { BuilderFilesFollow } from "../library/FilesFollowLine";
import GetDataButton from "../ui/GetDataButton";
import { artboardDataRows } from "./getdatarows";
import { artboardFactsOf } from "./artboarddata";

export default function SvgBuilderArtboards({ b }: { b: BuilderApi }) {
  useUploadNames(); // the File name filter follows a rename at once
  useSavedPackages(); // ↻ Changed only follows the database's answer…
  useLinksTurn(); // …and what it says of the files' drawings
  const unsaved = useListSaveProblem();
  if (b.templates.length === 0) return null;
  const groups = artboardGroups(b);
  const ids = visibleArtboards(b).map((a) => a.id);
  const listed = listedArtboardCount(b);
  return <section className="bld-artboards" data-testid="builder-artboards" aria-label="Final artboards" style={{ ["--art-h" as string]: `${b.prefs.artboardZoom}px` }}>
    {unsaved !== null && <p className="bld-save-problem" role="alert" data-testid="builder-save-problem">⚠ {unsaved}</p>}
    <div className="bld-artboards-top" data-testid="builder-artboards-top">{/* pinned under the builder header while the list scrolls (2026-12-15) */}
      <SvgBuilderArtboardFilters b={b} shown={ids.length} listed={listed} invalid={invalidArtboardCount(b)} />
      <ArtboardsHead b={b} ids={ids} />
      <BuilderFilesFollow on={b.libraryRepo !== null} />
    </div>
    {groups.length === 0
      ? <p className="bld-templates-empty" data-testid="builder-artboards-hint">{emptyHint(listed, b)}</p>
      : <div className="bld-artboard-list" tabIndex={0} data-testid="builder-artboard-list" onKeyDown={(e) => onListKeys(e, b, ids)}>
        {groups.map((g, k) => <ArtboardGroupView key={g.template.id} b={b} template={g.template} artboards={g.artboards}
          first={groups.slice(0, k).reduce((n, x) => n + x.artboards.length, 0)} />)}
      </div>}
  </section>;
}

/** Why the list is empty, in plain words (⚠ Problems only: 2026-12-29; ↻ Changed only: 2026-12-30). */
function emptyHint(listed: number, b: BuilderApi): string {
  const f = b.artboardFilter;
  if (listed === 0) return "Select one or more templates above to see their final artboards.";
  if (f.changedOnly) return knowsDbState(b) ? "No artboard changed since it was saved to the database matches — untick ↻ Changed only (or × Clear filters) to see the rest."
    : "↻ Changed only finds artboards on 🗄 Database only, once its icons are loaded — untick it to see the artboards here.";
  return f.problemsOnly ? "No artboards with problems match — untick ⚠ Problems only (or × Clear filters) to see the rest."
    : "No artboard matches the filters — × Clear filters shows them all again.";
}

function ArtboardsHead({ b, ids }: { b: BuilderApi; ids: string[] }) {
  const scope = checkedInView(ids, b.artboardSel.checked);
  return <div className="bld-templates-head">
    <SheetListSelection list="artboards" title="Final artboards" ids={ids} checked={b.artboardSel.checked} checks={b.actions.artboardChecks} />
    <ZoomSliderBase id="builder-artboard-zoom" testid="builder-artboard-zoom" label="PREVIEW" value={b.prefs.artboardZoom} onChange={b.actions.setArtboardZoom} />
    <div className="bld-templates-actions">
      <button type="button" className="svg-btn tiny" data-testid="builder-artboards-metadata" disabled={scope.length === 0}
        onClick={() => b.actions.generateArtboardsMetadata(scope)} title="One sheet-metadata request per checked artboard, after you confirm the exact requests">
        ✦ Generate metadata ({scope.length})</button>
      <AcceptMetadata b={b} scope={scope} />
      <button type="button" className="svg-btn tiny" data-testid="builder-artboards-rename" disabled={scope.length === 0}
        onClick={() => b.actions.renameArtboardsForUpload(scope)}
        title="Rename exported files of checked artboards from Title + Description (keeps ID and working name unchanged)">
        ✎ Rename for upload ({scope.length})</button>
      <ResetLooks b={b} scope={scope} />
      <GetDataButton testid="builder-artboards" count={scope.length} rows={() => artboardDataRows(b.artboards, scope, artboardFactsOf(b))} />
      <button type="button" className="svg-btn tiny danger" data-testid="builder-artboards-remove" disabled={scope.length === 0}
        onClick={() => b.actions.removeArtboards(scope)}>✕ Remove ({scope.length})</button>
      {b.editingArtboardId !== null && <button type="button" className="svg-btn tiny" data-testid="builder-artboard-close"
        onClick={b.actions.closeArtboard} title="Stop writing stage edits into the open artboard">Done</button>}
    </div>
  </div>;
}

/** ✓ Accept metadata (N) (2026-12-01): every valid metadata draft of the checked artboards accepted at once; N = those still waiting. */
function AcceptMetadata({ b, scope }: { b: BuilderApi; scope: readonly string[] }) {
  const waiting = b.artboards.filter((a) => scope.includes(a.id) && a.metadata !== null && a.metadata.state !== "accepted").length;
  return <button type="button" className="svg-btn tiny" data-testid="builder-accept-metadata" disabled={scope.length === 0}
    title="Accept the metadata of every checked artboard that passes validation — invalid ones are left as they are and counted"
    onClick={b.actions.acceptSelectedMetadata}>✓ Accept metadata ({waiting})</button>;
}

/** ↺ Template (N) (2026-11-23): the checked artboards in view that changed their own look follow their templates again. */
function ResetLooks({ b, scope }: { b: BuilderApi; scope: readonly string[] }) {
  const own = b.artboards.filter((a) => scope.includes(a.id) && overrideCount(a.overrides) > 0).map((a) => a.id);
  return <button type="button" className="svg-btn tiny" data-testid="builder-artboards-reset-look" disabled={own.length === 0}
    title="The checked artboards follow their template in everything again — their own look changes go (one Undo brings them back)"
    onClick={() => b.actions.resetArtboardLooks(own)}>↺ Template ({own.length})</button>;
}

function onListKeys(e: KeyboardEvent<HTMLDivElement>, b: BuilderApi, ids: string[]): void {
  if (isNativeListKeyTarget(e.target)) return;
  const k = e.key.toLowerCase();
  if (k === "arrowdown" || k === "arrowup") {
    const next = nextVisibleId(ids, b.artboardSel.active, k === "arrowdown" ? 1 : -1);
    if (next) b.actions.artboardGesture(next, "replace");
  } else if (k === "e" || k === "q") {
    b.actions.artboardChecks.set(b.artboardSel.active ? [b.artboardSel.active] : ids, k === "e");
  } else return;
  e.preventDefault();
}

/** `first`: the list position of this group's first row — a picture is drawn for the first rows and those near the visible area (ui/LazyPreview). */
function ArtboardGroupView({ b, template, artboards, first }: { b: BuilderApi; template: SheetTemplate; artboards: FinalArtboard[]; first: number }) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  return <div className="bld-artboard-group" data-testid={`builder-artboard-group-${template.id}`}>
    <div className="bld-artboard-group-head">
      <b>{template.name}</b><span>{artboards.length} artboard{artboards.length === 1 ? "" : "s"}</span>
      <button type="button" className="svg-btn tiny" data-testid={`builder-artboard-add-${template.id}`} onClick={() => b.actions.addArtboard(template.id)}>{addArtboardLabel(b.prefs.addCount, "Add artboard")}</button>
    </div>
    {artboards.length === 0 && <p className="bld-templates-empty">No artboards yet — ＋ Add artboard, then pick its icons.</p>}
    {artboards.map((a, k) => <Fragment key={a.id}>
      <LazyRow index={first + k}><ArtboardRow b={b} template={template} artboard={a} onToggleRename={() => setRenamingId((cur) => (cur === a.id ? null : a.id))} /></LazyRow>
      {renamingId === a.id && <ArtboardRenamePanel b={b} artboard={a} />}
      {b.artboardSel.active === a.id && <SvgBuilderRowMeta b={b} artboard={a} />}
    </Fragment>)}
  </div>;
}

function ArtboardRenamePanel({ b, artboard }: { b: BuilderApi; artboard: FinalArtboard }) {
  const names = useUploadNames();
  const workName = artboardWorkName(artboard, b.artboards, b.templates);
  const uploadName = artboard.uploadName ?? names[artboard.id] ?? null;
  return (
    <div className="bld-row-meta" data-testid={`builder-artboard-rename-panel-${artboard.id}`}>
      <UploadNameField id={artboard.id} workName={workName} uploadName={uploadName}
        titleText={artboard.metadata?.title ?? ""} descriptionText={artboard.metadata?.description ?? ""}
        onApply={(next) => b.actions.setArtboardUploadName(artboard.id, next)} />
    </div>
  );
}

function ArtboardRow({ b, template, artboard, onToggleRename }: {
  b: BuilderApi; template: SheetTemplate; artboard: FinalArtboard; onToggleRename: () => void;
}) {
  const active = b.artboardSel.active === artboard.id;
  const checked = b.artboardSel.checked.includes(artboard.id);
  const open = b.editingArtboardId === artboard.id;
  const look = artboardConfig(template, artboard);
  const cells = drawnCells(look.grid);
  const own = overrideCount(artboard.overrides);
  const onClick = (e: MouseEvent<HTMLDivElement>) => { if (isRowGestureClick(e)) b.actions.artboardGesture(artboard.id, selectIntent(e)); };
  return <div className={`bld-artboard-row${active ? " is-active" : ""}${open ? " is-open" : ""}`} data-testid={`builder-artboard-${artboard.id}`}
    aria-selected={active} onClick={onClick} onDoubleClick={(e) => { if (isRowGestureClick(e)) b.actions.openArtboard(artboard.id); }}>
    <input type="checkbox" data-testid={`builder-artboard-check-${artboard.id}`} aria-label={`Select ${artboard.name}`}
      checked={checked} onChange={() => b.actions.artboardChecks.toggle(artboard.id)} />
    <LazyPreview size={b.prefs.artboardZoom} width={Math.round(b.prefs.artboardZoom * template.config.artboard.width / template.config.artboard.height)}>
      <ArtboardPreview b={b} template={template} artboard={artboard} />
    </LazyPreview>
    <div className="bld-artboard-main">
      <ArtboardName artboard={artboard} onRename={b.actions.renameArtboard} />
      <ArtboardFacts b={b} artboard={artboard} cells={cells} />
    </div>
    <DeletedIconNote artboard={artboard} cells={cells} />
    <MetaState artboard={artboard} />
    <ArtboardDbNote b={b} artboard={artboard} />
    <RowActions b={b} artboard={artboard} own={own} onToggleRename={onToggleRename} />
  </div>;
}

/** The metadata state; an invalid one is a warning with its reasons beside it (2026-12-08) — no need to open the row. */
function MetaState({ artboard }: { artboard: FinalArtboard }) {
  const m = artboard.metadata;
  const why = m?.state === "invalid" ? (m.validation?.errors ?? []).join("; ") : "";
  return <>
    <span className="bld-meta-state" data-state={m?.state ?? "empty"} data-testid={`builder-artboard-meta-${artboard.id}`} title={why === "" ? undefined : why}>
      {m === null ? "no metadata" : `${m.state === "invalid" ? "⚠ " : ""}metadata ${m.state}`}</span>
    {why !== "" && <small className="bld-meta-why" data-testid={`builder-artboard-meta-why-${artboard.id}`} title={why}>{why}</small>}
  </>;
}

/** The row's end: exported chip, ↺ Template (own look changes), ↻ Metadata, ✕. */
function ArtboardFacts({ b, artboard, cells }: { b: BuilderApi; artboard: FinalArtboard; cells: number }) {
  const names = useUploadNames();
  const workName = artboardWorkName(artboard, b.artboards, b.templates);
  const upload = artboard.uploadName ?? names[artboard.id] ?? null;
  const custom = upload && upload !== workName ? upload : null;
  return (
    <span className="bld-artboard-facts">
      <code data-testid={`builder-artboard-id-${artboard.id}`}>{artboard.id}</code>
      {` · ${iconsShown(artboard, cells, b.discovery === null ? null : b.knownIds)}/${cells} icons · ${artboard.title === "" ? "no title yet" : artboard.title}`}
      {custom !== null && (
        <> · <span data-testid={`builder-artboard-upload-name-${artboard.id}`} title={`Upload file name: ${custom}`}>upload → {custom}</span></>
      )}
    </span>
  );
}

function RowActions({ b, artboard, own, onToggleRename }: {
  b: BuilderApi; artboard: FinalArtboard; own: number; onToggleRename: () => void;
}) {
  return <>
    {artboard.exportedAt !== null && <span className="v2-chip approved" data-testid={`builder-artboard-exported-${artboard.id}`}>exported</span>}
    {own > 0 && <button type="button" className="svg-btn tiny" data-testid={`builder-artboard-reset-${artboard.id}`}
      title={`${own} setting${own === 1 ? "" : "s"} changed on this artboard. Reset: follow the template in everything again`}
      onClick={() => b.actions.resetArtboardLook(artboard.id)}>↺ Template <small>{own}</small></button>}
    <button type="button" className="svg-btn tiny" data-testid={`builder-artboard-rename-btn-${artboard.id}`}
      title="Edit exported upload file name (stored in JSON only, never in metadata)"
      onClick={(e) => { e.stopPropagation(); onToggleRename(); }}>✎ File name</button>
    <button type="button" className="svg-btn tiny" data-testid={`builder-artboard-regen-${artboard.id}`} title="Generate this artboard's metadata again (the exact request is shown first)"
      onClick={() => b.actions.generateArtboardsMetadata([artboard.id])}>↻ Metadata</button>
    <button type="button" className="svg-btn tiny" data-testid={`builder-artboard-remove-${artboard.id}`} aria-label={`Remove ${artboard.name}`}
      onClick={() => b.actions.removeArtboards([artboard.id])}>✕</button>
  </>;
}

function ArtboardName({ artboard, onRename }: { artboard: FinalArtboard; onRename: (id: string, name: string) => void }) {
  const [text, setText] = useState(artboard.name);
  useEffect(() => { setText(artboard.name); }, [artboard.name]);
  return <input className="svg-input bld-artboard-name" data-testid={`builder-artboard-name-${artboard.id}`} value={text} maxLength={60}
    aria-label="Artboard name" onChange={(e) => setText(e.target.value)} onBlur={() => onRename(artboard.id, text)}
    onKeyDown={(e) => {
      if (e.key === "Enter") e.currentTarget.blur();
      if (e.key === "Escape") { setText(artboard.name); e.currentTarget.blur(); }
    }} />;
}

interface PictureArgs { template: SheetTemplate; artboard: FinalArtboard; assets: readonly BuilderIconAsset[]; texts: Readonly<Record<string, string>> }
const PICTURES = new Map<string, PictureArgs & { src: string }>();
const PICTURES_MAX = 512;

const sameTexts = (x: Readonly<Record<string, string>>, y: Readonly<Record<string, string>>) => {
  const keys = Object.keys(x);
  return keys.length === Object.keys(y).length && keys.every((k) => x[k] === y[k]);
};

function sameVisualArtboard(a: FinalArtboard, b: FinalArtboard): boolean {
  return a === b || (
    a.templateId === b.templateId
    && a.placedIds === b.placedIds
    && a.overrides === b.overrides
    && a.title === b.title
    && a.subtitle === b.subtitle
  );
}

/** One composed picture per artboard visual state, shared by the list and the stage strip: never recomposed on export/count/rename metadata ticks. */
function artboardPicture(p: PictureArgs): string {
  const hit = PICTURES.get(p.artboard.id);
  if (hit !== undefined && hit.template.config === p.template.config && hit.assets === p.assets && sameVisualArtboard(hit.artboard, p.artboard) && sameTexts(hit.texts, p.texts)) {
    return hit.src;
  }
  const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(artboardPreviewSvg({ template: p.template, artboard: p.artboard, assets: p.assets, svgTexts: p.texts }))}`;
  if (PICTURES.size >= PICTURES_MAX && !PICTURES.has(p.artboard.id)) {
    PICTURES.delete(PICTURES.keys().next().value as string);
  }
  PICTURES.set(p.artboard.id, { ...p, src });
  return src;
}

/** An artboard's picture (also the stage strip's thumbnails, 2026-11-16). */
export const ArtboardPreview = memo(function ArtboardPreview({ b, template, artboard }: { b: BuilderApi; template: SheetTemplate; artboard: FinalArtboard }) {
  useEffect(() => wantPreview(artboard.id), [artboard.id]); // its icons are read only while it is mounted (2026-12-16, previewdemand.ts)
  const texts = useTextSubset(artboard.placedIds, b.svgTexts); // recomposed only when its own icons change (2026-11-15)
  const ready = pictureReady(picturesOf(b), artboard.placedIds, texts);
  const src = useMemo(() => (!ready ? null : artboardPicture({ template, artboard, assets: b.assets, texts })), [ready, template, artboard, b.assets, texts]);
  const hover = useHoverPreview(src !== null, HOVER_LARGE);
  if (src === null) return <span className="bld-artboard-pic bld-pic-loading" data-testid={`builder-artboard-preview-${artboard.id}`} aria-label="Loading the preview" />;
  return <>
    <img className="bld-artboard-pic" src={src} alt={`Preview of ${artboard.name}`} data-testid={`builder-artboard-preview-${artboard.id}`} decoding="async"
      style={{ aspectRatio: String(template.config.artboard.width / template.config.artboard.height) }} {...hover.on} />
    {hover.at && <HoverPreview at={hover.at} src={src} alt={`${artboard.name} — full preview`} testid={`builder-artboard-hover-${artboard.id}`} large />}
  </>;
});
