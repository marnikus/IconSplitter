// actions/artboardmetaedit.ts — an artboard row's own metadata editor
// (2026-11-15, the upload tab's fields): edits and ✓ Accept are written into
// that artboard at once; an artboard open on the stage gets the same metadata
// there, so it shows no unsaved change.
import { acceptAllValid, acceptSheetMetadata, editSheetMetadata } from "../../lib/svgBuilder/metadata";
import type { SheetMetadata } from "../../lib/svgBuilder/types";
import type { BuilderActionContext, BuilderActions } from "../actiontypes";
import { saveArtboards } from "../artboardstore";
import { onDatabase } from "../sheetworld";
import { namedByText, namedOnArrival } from "../textnames";

export function artboardMetaEditActions(get: () => BuilderActionContext): Pick<BuilderActions, "editArtboardMetadata" | "acceptArtboardMetadata" | "acceptSelectedMetadata" | "nameByTexts"> {
  return {
    editArtboardMetadata: (id, patch) => {
      const c = get();
      setMetadata(c, id, editSheetMetadata(c.model.artboards.find((a) => a.id === id)?.metadata ?? null, patch));
    },
    acceptArtboardMetadata: (id) => acceptOne(get(), id),
    acceptSelectedMetadata: () => acceptSelected(get()),
    nameByTexts: () => nameByTexts(get()),
  };
}

/** Sheets that came with a text and no name, on 🗄 Database (../textnames.ts). */
function nameByTexts(ctx: BuilderActionContext): void {
  const named = onDatabase() ? namedOnArrival(ctx.model) : null;
  if (named === null) return;
  ctx.dispatch({ artboards: named });
  saveArtboards(named);
}

function setMetadata(ctx: BuilderActionContext, id: string, metadata: SheetMetadata): void {
  const artboards = namedByText(ctx.model, ctx.model.artboards.map((a) => (a.id === id ? { ...a, metadata, updated: new Date().toISOString() } : a)));
  ctx.dispatch({ artboards, ...(ctx.model.editingArtboardId === id ? { metadata } : {}) });
  saveArtboards(artboards);
}

/** The artboards ✓ Accept metadata works on: the checked ones, else those of the checked templates, else the open one. */
export function acceptTargets(m: Pick<BuilderActionContext["model"], "artboards" | "artboardSel" | "templateSel" | "editingArtboardId">): string[] {
  if (m.artboardSel.checked.length > 0) return [...m.artboardSel.checked];
  const templates = new Set(m.templateSel.checked);
  const ofTemplates = m.artboards.filter((a) => templates.has(a.templateId)).map((a) => a.id);
  if (ofTemplates.length > 0) return ofTemplates;
  return m.editingArtboardId === null ? [] : [m.editingArtboardId];
}

/** ✓ Accept metadata (2026-12-01): every valid draft of the selection accepted at once; invalid ones are left and counted. */
function acceptSelected(ctx: BuilderActionContext): void {
  const ids = acceptTargets(ctx.model);
  if (ids.length === 0) return ctx.say("Check the artboards (or their templates) whose metadata to accept", true);
  const out = acceptAllValid(ctx.model.artboards, ids);
  if (out.accepted + out.invalid > 0) { // the invalid ones are marked with their reasons — kept too
    const open = out.artboards.find((a) => a.id === ctx.model.editingArtboardId);
    const artboards = namedByText(ctx.model, out.artboards);
    ctx.dispatch({ artboards, ...(open !== undefined && ids.includes(open.id) ? { metadata: open.metadata } : {}) });
    saveArtboards(artboards);
  }
  const skipped = out.invalid > 0 ? ` · ${out.invalid} invalid — each is marked ⚠ with the reason on its row; “⚠ ${out.invalid} invalid” above the list shows only them` : "";
  ctx.say(out.accepted === 0 ? `No draft to accept in ${ids.length} artboard(s)${skipped}` : `Metadata accepted on ${out.accepted} artboard(s)${skipped}`, out.invalid > 0);
}

function acceptOne(ctx: BuilderActionContext, id: string): void {
  const artboard = ctx.model.artboards.find((a) => a.id === id);
  if (artboard?.metadata == null) return ctx.say("No metadata to accept", true);
  const accepted = acceptSheetMetadata(artboard.metadata);
  setMetadata(ctx, id, accepted);
  ctx.say(accepted.state === "accepted" ? `Metadata of “${artboard.name}” accepted` : `Metadata is invalid — ${accepted.validation?.errors.join("; ")}`, accepted.state !== "accepted");
}
