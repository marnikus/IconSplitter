// hotkeys.ts — the edit mode's keys (2026-11-06): the legend shown under the
// artboard (one entry per gesture, a small icon and a short description) and
// the edit-mode actions the session's own rules do not cover (moving between
// rows, save / discard & next, the stroke view, the tools). While edit mode is
// on, these and the session's keys are the only keys; off, none of them exist.

export interface HotkeyHelp { keys: string; icon: string; text: string }

export const EDIT_HOTKEYS: readonly HotkeyHelp[] = [
  { keys: "Click", icon: "⬉", text: "Select an anchor or a shape" },
  { keys: "Shift+Click", icon: "⊕", text: "Add a point · add / remove a shape" },
  { keys: "Alt+Click", icon: "⊖", text: "Remove a point from the selection" },
  { keys: "Alt+Click line", icon: "✄", text: "Remove the line between two points · the rest stays" },
  { keys: "Alt+Shift+Click line", icon: "✂", text: "Remove the part of a line between two crossings, or a tail" },
  { keys: "Alt+Shift+Click fill", icon: "◍", text: "Cut a filled area out — it becomes a hole" },
  { keys: "Ctrl+Shift+Drag areas", icon: "⬣", text: "Join the areas you drag over into the shape on top where you start (it keeps its colour)" },
  { keys: "Drag", icon: "✥", text: "Move anchor, handle, segment · a selected line or fill moves everything selected" },
  { keys: "Drag empty", icon: "⬚", text: "Box-select anchors (replaces)" },
  { keys: "Shift+Box", icon: "⊞", text: "Add the boxed points" },
  { keys: "Alt+Box", icon: "⊟", text: "Remove the boxed points" },
  { keys: "Double-click", icon: "⛶", text: "Select a whole line" },
  { keys: "Shift+Double-click", icon: "⊞", text: "Add a whole line to the selection" },
  { keys: "Alt+Double-click", icon: "⊟", text: "Exclude a whole line from the selection" },
  { keys: "Ctrl+A", icon: "▣", text: "Select all objects on the artboard" },
  { keys: "Ctrl+Click line", icon: "＋", text: "Insert an anchor" },
  { keys: "Ctrl+Click", icon: "◐", text: "Smooth ↔ corner point" },
  { keys: "Alt+Drag", icon: "⟀", text: "Break a handle pair" },
  { keys: "Shift+Drag", icon: "⌖", text: "Snap to ends and lines" },
  { keys: "Drag box handle", icon: "⤡", text: "Scale the selected points (2+)" },
  { keys: "Shift+Box handle", icon: "⊡", text: "Scale keeping proportions" },
  { keys: "Drag box edge", icon: "▱", text: "Skew the selected points by angle around the box centre (Shift: 15° steps)" },
  { keys: "Drag ○ / outside a corner", icon: "⟳", text: "Rotate the selected points (Shift: 15° steps)" },
  { keys: "Ctrl+E / E", icon: "⤧", text: "Transform the selected objects: drag the ⊕ anchor point anywhere; rotation turns around it, Shift+handle scales evenly around it · Esc / Enter / again to end" },
  { keys: "Delete", icon: "⌫", text: "Delete points, keep the line joined" },
  { keys: "Ctrl+Delete", icon: "✂", text: "Break the line at the points" },
  { keys: "Esc", icon: "⎋", text: "End path · deselect · then leave edit mode (asks to save changes)" },
  { keys: "Enter", icon: "✓", text: "Save and leave edit mode (nothing edited: just leave)" },
  { keys: "Ctrl+C", icon: "⧉", text: "Copy the selected points / lines" },
  { keys: "Ctrl+X", icon: "✂", text: "Cut the selected points / lines out, onto the clipboard" },
  { keys: "Ctrl+V", icon: "📋", text: "Paste in the same place, as a separate object (also into the next SVG)" },
  { keys: "Ctrl+Z", icon: "↶", text: "Undo (this session): edits and selections" },
  { keys: "Ctrl+Shift+Z", icon: "↷", text: "Redo (also Ctrl+Y)" },
  { keys: "V", icon: "⬉", text: "Select tool" },
  { keys: "P", icon: "✒", text: "Draw tool" },
  { keys: "K", icon: "🪣", text: "Fill tool: click a closed area to fill it with the current colour" },
  { keys: "Ctrl+Right-click", icon: "🪣", text: "Fill the closed area under the pointer with the current colour — with any tool" },
  { keys: "Alt+Click (Fill)", icon: "⌖", text: "Pick the colour under the pointer · with Shift also save it as a swatch" },
  { keys: "X", icon: "⇄", text: "Swap the current and the second colour" },
  { keys: "I", icon: "💧", text: "Eyedropper: click a colour — it becomes the current colour and goes on the selected shapes (fill, or a line's stroke)" },
  { keys: "Shift+I", icon: "◫", text: "Thin / preset stroke" },
  { keys: "Ctrl+Scroll", icon: "🔍", text: "Zoom 10–400% · 100% button resets" },
  { keys: "Middle-drag", icon: "✋", text: "Move the zoomed artboard" },
  { keys: "Arrows", icon: "✣", text: "Nudge selected points 1 unit (Shift 10)" },
  { keys: "←  →", icon: "⇆", text: "Previous / next SVG (nothing selected)" },
  { keys: "Ctrl+J", icon: "✂", text: "Preview the cut: highlight every tail to cut in this artwork · again to turn the preview off" },
  { keys: "Ctrl+L", icon: "✓", text: "Apply the highlighted cut" },
  { keys: "Ctrl+]  Ctrl+[", icon: "⧉", text: "Selected shapes and groups one layer forward / back" },
  { keys: "Ctrl+Shift+]  [", icon: "⇅", text: "Selected shapes and groups to the front / to the back" },
  { keys: "Ctrl+G", icon: "▣", text: "Group the selected shapes, lines or pieces: a click on one selects them all" },
  { keys: "Ctrl+Shift+G", icon: "▢", text: "Ungroup: the group around the selected shapes opens, one level per press" },
  { keys: "Ctrl+Shift+E", icon: "◎", text: "Expand stroke: the selected lines become filled outlines" },
  { keys: "Ctrl+Shift+D", icon: "◩", text: "Divide: cut the selected overlapping fills into pieces" },
  { keys: "0", icon: "◉", text: "Isolate the selected objects (the rest is dimmed and locked) · again to leave" },
  { keys: "Ctrl+Shift+S", icon: "💾", text: "Save, approve & next SVG" },
  { keys: "Ctrl+Shift+X", icon: "✕", text: "Discard, decline & next SVG" },
];

export type ModalAction = "prev" | "next" | "save-next" | "decline-next" | "toggle-stroke" | "tool-select" | "tool-draw" | "cut-highlight" | "cut-apply"
  | "layer-forward" | "layer-backward" | "layer-front" | "layer-back" | "tool-fill" | "swap-colors" | "expand-stroke" | "divide" | "group" | "ungroup" | "isolate" | "tool-eyedrop"
  | "transform";

/** E = transform mode too (Illustrator's Free Transform key): Chrome keeps Ctrl+T for a new tab, so Ctrl+E is the Ctrl key (2026-12-04). */
const PLAIN: Record<string, ModalAction> = { arrowleft: "prev", arrowright: "next", i: "tool-eyedrop", v: "tool-select", p: "tool-draw", k: "tool-fill", x: "swap-colors", "0": "isolate", e: "transform" };
/** Shift alone (2026-11-30): Shift+I is the stroke view now that I is the eyedropper. */
const SHIFT: Record<string, ModalAction> = { i: "toggle-stroke" };
const CTRL_SHIFT: Record<string, ModalAction> = { s: "save-next", x: "decline-next", e: "expand-stroke", d: "divide", g: "ungroup" };
/** The tail cutter: Ctrl+J highlights, Ctrl+L applies (Ctrl+Z, C, V … stay the session's own). */
const CTRL: Record<string, ModalAction> = { j: "cut-highlight", l: "cut-apply", g: "group", t: "transform", e: "transform" };

type KeyLike = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey"> & { code?: string };

/**
 * The key's letter for the shortcuts (2026-12-04): on a non-Latin layout (the
 * E key types "у" on a Russian one) the PHYSICAL key's Latin letter, so E,
 * Ctrl+Z, Ctrl+A … work whatever layout is on. Latin layouts keep their own key.
 */
export function layoutKey(e: { key: string; code?: string; shiftKey?: boolean }): string {
  const m = /^Key([A-Z])$/.exec(e.code ?? "");
  if (m === null || e.key.length !== 1 || e.key.charCodeAt(0) < 128) return e.key;
  return e.shiftKey === true ? m[1] : m[1].toLowerCase();
}

/** The edit-mode action a key asks for, or null (the session's own keys are not here). */
export function modalKeyAction(e: KeyLike): ModalAction | null {
  const key = e.code === "Numpad0" ? "0" : layoutKey(e).toLowerCase(); // the numpad's 0 types "Insert" with Num Lock off
  const ctrl = e.ctrlKey || e.metaKey;
  const shifted = e.shiftKey && !ctrl && !e.altKey ? SHIFT[key] : undefined;
  return layerKey(e) ?? shifted ?? tableFor(ctrl, e)[key] ?? null;
}

/**
 * Ctrl+] / Ctrl+[ (Shift: front / back, 2026-11-27). Read by the physical key
 * (`code`), so a keyboard layout whose bracket keys type other letters works.
 */
const LAYER_SIDE: Record<string, 1 | -1> = { BracketRight: 1, "]": 1, "}": 1, BracketLeft: -1, "[": -1, "{": -1 };
const LAYER_ACTION: Record<string, ModalAction> = { "1": "layer-forward", "-1": "layer-backward", "1s": "layer-front", "-1s": "layer-back" };

function layerKey(e: KeyLike): ModalAction | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  const side = LAYER_SIDE[e.code ?? ""] ?? LAYER_SIDE[e.key];
  return side === undefined ? null : LAYER_ACTION[`${side}${e.shiftKey ? "s" : ""}`];
}

const NONE: Record<string, ModalAction> = {};

/** The key table the held modifiers select (Alt alone, or Ctrl+Alt, has none). */
function tableFor(ctrl: boolean, e: Pick<KeyboardEvent, "shiftKey" | "altKey">): Record<string, ModalAction> {
  if (ctrl && e.shiftKey) return CTRL_SHIFT;
  if (ctrl) return e.altKey ? NONE : CTRL;
  return e.altKey ? NONE : PLAIN;
}
