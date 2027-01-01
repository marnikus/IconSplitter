// useModeKeys.ts — the edit mode's own keys (2026-11-06; own file 2026-11-30),
// asked before the session's: the Save / Discard / Stay question's answers,
// Esc leaving the edit mode once it has nothing of its own left to end, and
// the actions of hotkeys.ts (rows, tools, stroke view, cutter, layers, shapes).

import type { EditorState } from "../../lib/pathedit/gesture";
import type { Arrange } from "../../lib/pathedit/layers";
import { swapColors } from "../../lib/pathedit/palette";
import { setTool, type Tool } from "../../lib/pathedit/session";
import { changePalette } from "./editcolors";
import { modalKeyAction, type ModalAction } from "./hotkeys";
import type { EditMode } from "./useEditMode";
import type { EditShapes } from "./useEditShapes";
import type { EditorTailCut } from "./useEditorTailCut";
import { cancelLayerDrag } from "./useLayerDrag";

export interface KeyParts {
  leave: EditMode["leave"];
  resolveLeave: EditMode["resolveLeave"];
  go: EditMode["go"];
  close: () => void;
  cut: EditorTailCut;
  toggleView: () => void;
  st: EditorState | null;
  setSt: (st: EditorState) => void;
  arrange: (how: Arrange) => void;
  shapes: EditShapes;
  isolate: () => void;
}

/** Has Esc nothing of its own left to do — no gesture, no line being drawn, nothing selected? Then it leaves the edit mode. */
function nothingToEnd(st: EditorState | null): boolean {
  if (st === null) return true;
  const s = st.session;
  return st.drag === null && s.active === null && s.selection.length === 0 && s.objects.length === 0;
}

/** Esc ends what the session itself does not know of: a dragged row of the Layers list, then — nothing else left to end — the edit mode. */
function escaped(k: KeyParts, e: KeyboardEvent): boolean {
  if (e.key !== "Escape") return false;
  if (cancelLayerDrag()) return true;
  if (!nothingToEnd(k.st)) return false;
  k.close();
  return true;
}

/** While the Save / Discard / Stay question is open it owns the keys: Esc stays, Enter saves. */
function answerKey(k: KeyParts, e: KeyboardEvent): boolean {
  if (k.leave === null) return false;
  if (e.key === "Escape") k.resolveLeave("stay");
  if (e.key === "Enter") k.resolveLeave("save");
  return true;
}

export function useModeKeys(k: KeyParts): (e: KeyboardEvent) => boolean {
  return (e: KeyboardEvent) => {
    if (answerKey(k, e) || escaped(k, e)) return true;
    const action = modalKeyAction(e);
    if (action === null) return false;
    if ((action === "prev" || action === "next") && (k.st?.session.selection.length ?? 0) > 0) return false;
    runAction(action, k);
    return true;
  };
}

function runAction(action: ModalAction, k: KeyParts): void {
  const tool = (t: Tool) => { if (k.st !== null) k.setSt({ ...k.st, session: setTool(k.st.session, t) }); };
  const run: Record<ModalAction, () => void> = {
    prev: () => k.go(-1, "ask"),
    next: () => k.go(1, "ask"),
    "save-next": () => k.go(1, "save-approve"),
    "decline-next": () => k.go(1, "discard-decline"),
    "toggle-stroke": k.toggleView,
    "tool-select": () => tool("select"),
    "tool-draw": () => tool("draw"),
    "tool-fill": () => tool("fill"),
    "tool-eyedrop": () => tool("eyedrop"),
    "swap-colors": () => changePalette(swapColors),
    "expand-stroke": k.shapes.expand,
    divide: k.shapes.divide,
    group: k.shapes.group,
    ungroup: k.shapes.ungroup,
    isolate: k.isolate,
    transform: k.shapes.transform,
    "cut-highlight": k.cut.highlight,
    "cut-apply": k.cut.apply,
    "layer-forward": () => k.arrange("forward"),
    "layer-backward": () => k.arrange("backward"),
    "layer-front": () => k.arrange("front"),
    "layer-back": () => k.arrange("back"),
  };
  run[action]();
}
