// SvgBuilderStageActions.tsx — the stage's top-right buttons (2026-11-14):
// while a template is edited and its look changed, ✓ Save template and
// ↺ Reset appear beside ↻ Reshuffle (Reset is one undo step); ＋ Save as new
// template whenever a template or an artboard is on the stage (2026-11-23).
// Closing the page with unsaved template edits asks the browser's leave question.
import { useEffect } from "react";
import { templateChanged } from "../lib/svgBuilder/templates";
import { editedTemplate } from "./actions/leaveguard";
import { artboardChanged } from "./artboarddraft";
import type { BuilderApi } from "./useSvgBuilder";

export default function SvgBuilderStageActions({ b }: { b: BuilderApi }) {
  const template = editedTemplate(b);
  const dirty = template !== null && templateChanged(template, b.config);
  const artboardDirty = artboardChanged(b, b.checked);
  const auto = b.prefs.autoSave, saveNow = b.actions.autoSaveEdits;
  useEffect(() => {
    if (!dirty && !artboardDirty) return undefined;
    // Auto-save (2026-11-30): closing the page saves instead of asking
    const ask = (e: BeforeUnloadEvent) => { if (auto) { saveNow(); return; } e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty, artboardDirty, auto, saveNow]);
  const artboard = b.artboards.find((a) => a.id === b.editingArtboardId) ?? null;
  return <div className="bld-float-actions" data-testid="builder-stage-actions">
    <AutoSaveBox b={b} />
    {artboard !== null && <button type="button" className="svg-btn" data-testid="builder-edit-main-template"
      title="Edit the template this artboard comes from (the artboard's own changes are already saved)"
      onClick={() => b.actions.editTemplate(artboard.templateId)}>✎ Edit main template</button>}
    {artboardDirty && artboard !== null && <ArtboardDraftButtons b={b} name={artboard.name} />}
    {dirty && <TemplateDraftButtons b={b} name={template.name} />}
    <SaveAsNewButton b={b} from={artboard?.name ?? template?.name} />
    <button type="button" className="svg-btn bld-float-reshuffle" data-testid="builder-reshuffle-stage" disabled={b.assets.length === 0}
      onClick={b.actions.reshuffle}>↻ Reshuffle</button>
  </div>;
}

/** Auto-save (2026-11-30): a remembered checkbox — edits saved by themselves, leaving never asks. */
function AutoSaveBox({ b }: { b: BuilderApi }) {
  return <label className="v2-chip bld-auto-save" title="Template and artboard edits are saved by themselves after a short pause, and leaving them never asks Save / Discard — so ✓ Save and ↺ Reset show only for a moment. Undo still works.">
    <input type="checkbox" data-testid="builder-auto-save" checked={b.prefs.autoSave} onChange={(e) => b.actions.setAutoSave(e.target.checked)} /> Auto-save
  </label>;
}

/** ↺ Reset / ✓ Save template: only while the edited template's look changed. */
function TemplateDraftButtons({ b, name }: { b: BuilderApi; name: string }) {
  return <>
    <button type="button" className="svg-btn" data-testid="builder-stage-template-reset" onClick={b.actions.resetTemplate}
      title={`Back to the saved look of “${name}” (Undo brings the changes back)`}>↺ Reset</button>
    <button type="button" className="svg-btn primary" data-testid="builder-stage-template-save" onClick={b.actions.saveTemplate}
      title={`Write the changes into “${name}” and finish editing`}>✓ Save template</button>
  </>;
}

/** ＋ Save as new template (2026-11-23): the look on the stage kept as a new template; the template or artboard it came from stays as it was. */
function SaveAsNewButton({ b, from }: { b: BuilderApi; from: string | undefined }) {
  if (from === undefined) return null; // nothing open on the stage: ＋ Save template already makes a new one
  return <button type="button" className="svg-btn" data-testid="builder-stage-template-save-new" onClick={b.actions.saveTemplateAsNew}
    title={`Save this look as a new template — “${from}” stays as it was`}>＋ Save as new template</button>;
}

/** ↺ Reset / ✓ Save artboard: only while the open artboard has unsaved edits. */
function ArtboardDraftButtons({ b, name }: { b: BuilderApi; name: string }) {
  return <>
    <button type="button" className="svg-btn" data-testid="builder-stage-artboard-reset" onClick={b.actions.resetArtboard}
      title={`Back to the saved “${name}”`}>↺ Reset</button>
    <button type="button" className="svg-btn primary" data-testid="builder-stage-artboard-save" onClick={b.actions.saveArtboard}
      title={`Save the changes into “${name}”`}>✓ Save artboard</button>
  </>;
}
