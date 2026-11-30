// useEditFill.ts — the Fill tool's presses in edit mode (2026-11-27). With the
// tool on, a click fills the closed area under it with the current colour
// (lib/pathedit/bucket); Alt+click picks the colour under the pointer into the
// current colour instead, and Alt+Shift+click also saves it as a swatch. The
// colour bar's "fill selected" recolours the selected shapes. Each is one undo
// step of the session.

import { useCallback, useRef } from "react";
import { fillAt, paintObjects } from "../../lib/pathedit/bucket";
import type { EditorState, PointerInput } from "../../lib/pathedit/gesture";
import type { PathModel } from "../../lib/pathedit/model";
import { cssToHex, saveSwatch, withFg } from "../../lib/pathedit/palette";
import { commit, keepOrder, setTool, type EditSession } from "../../lib/pathedit/session";
import { colorObjects } from "../../lib/pathedit/recolour";
import { onFreeLines } from "../../lib/pathedit/isolate";
import { pathTagCount } from "../../lib/pathedit/svgdoc";
import { changePalette, getPalette } from "./editcolors";

/** The colour the session set on object `o`: its fill, else its line colour (2026-11-30). */
const sessionColor = (model: PathModel, o: number): string | undefined => model.paint?.[o] ?? model.strokes?.[o];

/** The colour of the shape under the pointer: the session's own fill, else what the browser draws (fill, or the line's colour). */
export function colorUnder(e: Event, model: PathModel): string | null {
  const el = e.composedPath()[0] as Element | undefined;
  const raw = el?.getAttribute?.("data-edit-path");
  if (el === undefined || raw === null || raw === undefined) return null;
  const own = sessionColor(model, Number(raw));
  if (own !== undefined) return own;
  const look = getComputedStyle(el);
  return cssToHex(look.fill) ?? cssToHex(look.stroke);
}

function pick(e: PointerEvent, model: PathModel): void {
  const color = colorUnder(e, model);
  if (color === null) return;
  changePalette((p) => (e.shiftKey ? saveSwatch(withFg(p, color), color) : withFg(p, color)));
}

/**
 * The eyedropper (2026-11-30, I): the colour drawn where the click is becomes the current colour and goes
 * on the selected shapes (a filled one's fill, a line-only one's stroke) — one undo step; the selection stays.
 * Once a colour is taken, the Select tool is back (user, 2026-11-30).
 */
function eyedrop(e: PointerEvent, st: EditorState, setSt: (st: EditorState) => void): void {
  const color = colorUnder(e, st.session.model);
  if (color === null) return;
  changePalette((p) => withFg(p, color));
  const s = st.session;
  const next = s.objects.length > 0 ? colorObjects(s.model, s.objects, color) : null;
  setSt({ ...st, session: setTool(next === null ? s : commit(s, next), "select") });
}

/** Ctrl (or ⌘) + right-click: fill the closed area there with the current colour, whatever the tool (2026-11-30). */
export const isQuickFill = (e: Pick<MouseEvent, "button" | "ctrlKey" | "metaKey">): boolean => e.button === 2 && (e.ctrlKey || e.metaKey === true);

export interface EditFill {
  /** A press on the artboard; true = the Fill tool used it. */
  onPress: (input: PointerInput, e: PointerEvent) => boolean;
  /** Fills the selected shapes with the current colour. */
  fillSelected: () => void;
  /** The colour bar's colour on the selected shapes, live (fill, or a line-only shape's stroke); changes in a row are one undo step. */
  paintSelected: (color: string) => void;
}

export function useEditFill(source: string, st: EditorState | null, setSt: (st: EditorState) => void): EditFill {
  const apply = useCallback((state: EditorState, next: PathModel | null) => {
    if (next !== null) setSt({ ...state, session: commit(state.session, next) });
  }, [setSt]);
  const onPress = useCallback((input: PointerInput, e: PointerEvent) => {
    const quick = isQuickFill(e); // Ctrl + right-click fills with any tool (2026-11-30)
    if (st !== null && !quick && st.session.tool === "eyedrop") { eyedrop(e, st, setSt); return true; }
    if (st === null || (!quick && st.session.tool !== "fill")) return false;
    if (e.altKey && !quick) pick(e, st.session.model);
    else apply(st, onFreeLines(st.session, (m) => fillAt(m, input.p, getPalette().fg, pathTagCount(source)))); // isolate: free lines only
    return true;
  }, [st, source, apply, setSt]);
  const fillSelected = useCallback(() => {
    if (st !== null && st.session.objects.length > 0) apply(st, paintObjects(st.session.model, st.session.objects, getPalette().fg));
  }, [st, apply]);
  const paintSelected = usePaintSelected(st, setSt);
  return { onPress, fillSelected, paintSelected };
}

/**
 * Live colour (2026-11-30): each change of the bar's colour recolours the selected shapes. While nothing
 * else happened since the last one (the session is the one it made), the change replaces it — dragging in
 * the colour picker is one undo step.
 */
function usePaintSelected(st: EditorState | null, setSt: (st: EditorState) => void): (color: string) => void {
  const last = useRef<EditSession | null>(null);
  return useCallback((color: string) => {
    if (st === null || st.session.objects.length === 0) return;
    const s = st.session;
    const next = colorObjects(s.model, s.objects, color);
    if (next === null) return;
    const session = last.current === s ? { ...s, model: keepOrder(s.model, next) } : commit(s, next);
    last.current = session;
    setSt({ ...st, session });
  }, [st, setSt]);
}
