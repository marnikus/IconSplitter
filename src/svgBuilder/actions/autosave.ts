// actions/autosave.ts — Auto-save (2026-11-30, user: "all edits are saved
// automatically, no need to confirm save after editing templates or
// artboards"). A remembered checkbox on the stage. While it is ticked, a short
// pause after an edit saves the open artboard (else the edited template, with
// its folder's template.json) quietly, and leaving them never asks — the leave
// guard saves first (leaveguard.ts, dialog "leave-auto").
import type { BuilderActionContext, BuilderActions } from "../actiontypes";
import { saveArtboard } from "./artboards";
import { prefs } from "./config";
import { unsavedSubject } from "./leaveguard";
import { saveTemplateToFolder } from "./templates";

export const AUTO_SAVE_PAUSE_MS = 600;

export function autoSaveActions(get: () => BuilderActionContext): Pick<BuilderActions, "setAutoSave" | "autoSaveEdits"> {
  return { setAutoSave: (on) => setAutoSave(get, on), autoSaveEdits: () => autoSaveEdits(get) };
}

function setAutoSave(get: () => BuilderActionContext, on: boolean): void {
  const ctx = get();
  prefs(ctx, { autoSave: on });
  if (on) saveNow(get);
  ctx.say(on ? "Auto-save on — template and artboard edits are saved by themselves" : "Auto-save off — leaving unsaved edits asks Save / Discard again");
}

/** The edits on the stage, saved now when they changed and no question is open (quiet). */
function autoSaveEdits(get: () => BuilderActionContext): void {
  const ctx = get();
  if (!ctx.model.prefs.autoSave || ctx.model.dialog !== "none") return;
  saveNow(get);
}

function saveNow(get: () => BuilderActionContext): void {
  const ctx = get();
  const subject = unsavedSubject(ctx);
  if (subject === null) return;
  if (subject.kind === "artboard") saveArtboard({ ...ctx, say: () => undefined });
  else saveTemplateToFolder(get, true);
}
