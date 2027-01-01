// useEditMode.ts — everything the full-screen edit mode does on one icon
// (2026-11-06): paints the artboard, starts the session once the icon is drawn,
// keeps only the changed shapes and pooled overlay layers in step with the
// working model (without re-serializing the full SVG document on pointermove),
// and owns edit hotkeys + neighbour navigation.

import { OVERLAY_STROKE_CSS } from "./overlaymarks";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { editorState, type EditorState } from "../../lib/pathedit/gesture";
import { IDENTITY, invertAffine, MODEL_EXTRAS, multiplyAffine, type Affine, type PathModel } from "../../lib/pathedit/model";
import { addedData, changedPreviewData, hasDirtyObjects, loadObjects, loadWritten, writeObjects, writtenOwners } from "../../lib/pathedit/objects";
import { newSession } from "../../lib/pathedit/session";
import { arrangeSession, type Arrange } from "../../lib/pathedit/layers";
import { isLocked, toggleIsolate } from "../../lib/pathedit/isolate";
import { liveOrder } from "./liveorder";
import { livePaint } from "./livepaint";
import { useEditFill } from "./useEditFill";
import { useSelectedColor } from "./useSelectedColor";
import { useEditShapes, type EditShapes } from "./useEditShapes";
import { cachedPathTags, GEOMETRY, pathTagCount, type PathTag } from "../../lib/pathedit/svgdoc";
import { PREVIEW_CSS } from "../../lib/svgpreview";
import { useEditSettings } from "../editsettings";
import { SVG_STROKE_SHEET } from "../strokesheet";
import { clearEditOverlay, drawEditOverlay } from "./editoroverlay";
import type { EditPast } from "./editpast";
import { useModeKeys } from "./useModeKeys";
import { cutIntoSession, useEditorTailCut, type EditorTailCut } from "./useEditorTailCut";
import { useRowMoves } from "./useRowMoves";
import { useAutosave, type Autosave } from "./useEditAutosave";
import { toPathSpace, useEditorInput } from "./useEditorInput";
import { usePreviewZoom, type PreviewZoom } from "../../ui/usePreviewZoom";

export type EditReview = "approved" | "declined";

export interface EditNav {
  canPrev: boolean;
  canNext: boolean;
  /** "3 / 120 · name SVG v2" */
  position: string;
  /** `decision`: Ctrl+Shift+S ("approved") or Ctrl+Shift+X ("declined") before moving on. */
  onGo: (dir: 1 | -1, markup: string | null, decision?: EditReview) => void;
}

export type StrokeView = "preset" | "thin";

const THIN_CSS = `<style>svg :is(path,circle,ellipse,rect,line,polyline,polygon){stroke-width:${OVERLAY_STROKE_CSS("1px")} !important;vector-effect:non-scaling-stroke !important}</style>`;
const FREE_CSS = "<style>svg{overflow:visible}</style>";

type ScreenCtm = { getScreenCTM?: () => Affine | null };
const screenOf = (el: Element | null): Affine | null => (el as unknown as ScreenCtm | null)?.getScreenCTM?.() ?? null;

/** Each shape's matrix into the icon's root space (its own transforms and its groups'). */
function objectMatrices(root: ShadowRoot, count: number): Affine[] {
  const svg = screenOf(root.querySelector("svg"));
  const invSvg = svg === null ? null : invertAffine(svg);
  return Array.from({ length: count }, (_, i) => {
    const path = screenOf(root.querySelector(`[data-edit-path="${i}"]`));
    return invSvg === null || path === null ? IDENTITY : multiplyAffine(invSvg, path);
  });
}

/** Paints the icon (re-painted when the stroke view changes); the counter tells the overlay to redraw. */
function useArtboard(host: RefObject<HTMLDivElement | null>, html: string, view: StrokeView): number {
  const [painted, setPainted] = useState(0);
  useEffect(() => {
    const node = host.current;
    if (node === null) return;
    const root = node.shadowRoot ?? node.attachShadow({ mode: "open" });
    root.innerHTML = `${PREVIEW_CSS}${FREE_CSS}${view === "thin" ? THIN_CSS : ""}${html}`;
    const r = root as ShadowRoot & { adoptedStyleSheets?: CSSStyleSheet[] };
    if (view === "preset") SVG_STROKE_SHEET.adopt(root);
    else if (r.adoptedStyleSheets !== undefined) r.adoptedStyleSheets = r.adoptedStyleSheets.filter((s) => s !== SVG_STROKE_SHEET.sheet());
    setPainted((n) => n + 1);
  }, [host, html, view]);
  return painted;
}

/** Starts the session once the icon is drawn (the matrices need the drawn shapes). */
function useStartSession(host: RefObject<HTMLDivElement | null>, source: string, html: string) {
  const [st, setSt] = useState<EditorState | null>(null);
  const matrices = useRef<Affine[]>([]);
  useEffect(() => {
    const root = host.current?.shadowRoot ?? null;
    if (root === null) return;
    const count = pathTagCount(source);
    matrices.current = objectMatrices(root, count);
    setSt(editorState(newSession(loadObjects(source, matrices.current), count === 1 ? [0] : [])));
  }, [host, source, html]);
  return { st, setSt, matrices };
}

interface PaintSync {
  painted: number;
  source: string;
  model: PathModel | null;
}

interface PaintParams {
  source: string;
  st: EditorState | null;
  matrices: Affine[];
  anchorPx: number;
  painted: number;
  zoomScale: number;
  view: StrokeView;
}

function flushLiveArtboard(root: ShadowRoot, sync: { current: PaintSync }, tags: readonly PathTag[], p: PaintParams): void {
  const svg = root.querySelector("svg");
  if (svg === null) return;
  if (p.st === null) {
    sync.current = { painted: p.painted, source: p.source, model: null };
    clearEditOverlay(root);
    return;
  }
  const model = p.st.session.model;
  const prev = layersShown(root, p.source, model, sync.current.painted === p.painted && sync.current.source === p.source ? sync.current.model : null);
  for (const [index, d] of changedPreviewData(tags, p.st.session, p.matrices, prev)) {
    const t = tags[index];
    if (t !== undefined) liveShape(root, t, d);
  }
  syncLook(root, model, prev, p.matrices);
  sync.current = { painted: p.painted, source: p.source, model };
  drawEditOverlay(svg, p.st, { u: toPathSpace(svg, 0, 0)?.unitsPerPx ?? 1, anchorPx: p.anchorPx, guide: p.view === "thin" });
}

/** Draws the layers where the session has them (a drag of points never moves one); the model the shapes still show, or null when they are the file's again. */
function layersShown(root: ShadowRoot, source: string, model: PathModel, shown: PathModel | null): PathModel | null {
  if (shown !== null && shown.tree === model.tree && shown.adds === model.adds) return shown;
  return liveOrder(root, source, model) ? null : shown;
}

/** Shows the model's fills and the shapes it made, when they changed since the last paint. */
function syncLook(root: ShadowRoot, model: PathModel, shown: PathModel | null, matrices: readonly Affine[]): void {
  const full = MODEL_EXTRAS.some((k) => model[k] !== shown?.[k]);
  if (full || (model.adds ?? []).length > 0) livePaint(root, model, (o) => addedData(model, o, matrices, 3), full);
}

/** Updates ONLY shapes whose SubPath references changed, then incrementally updates the overlay. */
function usePaintSession(host: RefObject<HTMLDivElement | null>, p: PaintParams): void {
  const sync = useRef<PaintSync>({ painted: -1, source: "", model: null });
  const tags = useMemo(() => cachedPathTags(p.source), [p.source]);
  useEffect(() => {
    const root = host.current?.shadowRoot ?? null;
    if (root !== null) flushLiveArtboard(root, sync, tags, p);
  }, [host, p, tags]);
}

function liveShape(root: ShadowRoot, t: PathTag, d: string): void {
  const el = root.querySelector(`[data-edit-path="${t.index}"]`);
  if (el === null) return;
  if (el.tagName.toLowerCase() === "path") { el.setAttribute("d", d); return; }
  if (d === t.d) return;
  const path = el.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "path");
  for (const a of Array.from(el.attributes)) if (!GEOMETRY[t.kind].includes(a.name)) path.setAttribute(a.name, a.value);
  path.setAttribute("d", d);
  el.replaceWith(path);
}

/** Isolate mode on the artboard: the locked shapes are dimmed (again after a repaint, and when the session makes a shape). */
function useDimLocked(host: RefObject<HTMLDivElement | null>, st: EditorState | null, painted: number): void {
  const locked = st?.session.locked;
  const adds = st?.session.model.adds, tree = st?.session.model.tree; // a moved layer is drawn anew
  useEffect(() => {
    const root = host.current?.shadowRoot ?? null;
    for (const el of Array.from(root?.querySelectorAll("[data-edit-path]") ?? []) as (Element & { style: CSSStyleDeclaration })[]) {
      if (el.closest("[data-edit-overlay]") !== null) continue;
      el.style.opacity = isLocked({ locked }, Number(el.getAttribute("data-edit-path"))) ? "0.25" : "";
    }
  }, [host, locked, adds, tree, painted]);
}

export interface EditModeArgs {
  host: RefObject<HTMLDivElement | null>;
  margin?: RefObject<HTMLDivElement | null>;
  board: RefObject<HTMLDivElement | null>;
  source: string;
  html: string;
  onFinish: (markup: string) => void;
  /** Leaves the edit mode without writing (Esc, and Enter with nothing edited). */
  onClose?: () => void;
  /** The host's writer for "Save changes after edit"; absent = this editor cannot save by itself. */
  onAutoSave?: (markup: string) => Promise<boolean>;
  nav?: EditNav;
  /** What was saved before this session (editpast.ts). */
  past?: EditPast;
}

export interface EditMode {
  st: EditorState | null;
  setSt: (st: EditorState) => void;
  view: StrokeView;
  toggleView: () => void;
  leave: 1 | -1 | "close" | null;
  resolveLeave: (choice: "save" | "discard" | "stay") => void;
  go: (dir: 1 | -1, mode: "ask" | "save" | "discard" | "save-approve" | "discard-decline") => void;
  finish: () => void;
  dirty: boolean;
  zoom: PreviewZoom;
  cut: EditorTailCut;
  /** Fills the selected shapes with the current colour (the colour bar). */
  fillSelected: () => void;
  /** The bar's colour on the selected shapes, live (2026-11-30). */
  paintSelected: (color: string) => void;
  /** Expand stroke and Divide on the selected shapes. */
  shapes: EditShapes;
  /** Enters isolate mode on the selected objects, or leaves it (the key 0). */
  isolate: () => void;
  /** "Save changes after edit": is it offered, on, and how the last write went. */
  autosave: Autosave;
}

export function useEditMode(a: EditModeArgs): EditMode {
  const { anchorPx, pickPx } = useEditSettings();
  const [view, setView] = useState<StrokeView>("preset");
  const painted = useArtboard(a.host, a.html, view);
  const zoom = usePreviewZoom(a.board);
  const { st, setSt, matrices } = useStartSession(a.host, a.source, a.html);
  usePaintSession(a.host, { source: a.source, st, matrices: matrices.current, anchorPx, painted, zoomScale: zoom.view.scale, view });
  const edited = useMemo(() => st !== null && hasDirtyObjects(st.session), [st]), unsaved = a.past?.unsaved === true, dirty = edited || unsaved;
  // an earlier drawing that is only shown is something to save as it is
  const markup = useCallback(() => (st === null ? null : !edited && unsaved ? a.source : writeObjects(a.source, st.session, matrices.current)), [st, edited, unsaved, a.source, matrices]);
  const getCurrent = useCallback(() => markup() ?? a.source, [markup, a.source]);
  const applyCut = useCallback((text: string) => {
    if (st !== null) setSt(cutIntoSession(st, loadWritten(text, { source: a.source, model: st.session.model, matrices: matrices.current })));
  }, [st, setSt, a.source, matrices]);
  const owners = useCallback(() => (st === null ? [] : writtenOwners(a.source, st.session.model)), [st, a.source]);
  const cut = useEditorTailCut({ host: a.host, getCurrent, owners, model: st?.session.model ?? null, opened: st?.session.original ?? null, html: a.html, view, applyCut });
  const autosave = useAutosave({ st, source: a.source, unsaved, text: () => (dirty ? markup() : a.source), save: a.onAutoSave });
  const { leave, resolveLeave, go, finish, close } = useRowMoves({ nav: a.nav, onFinish: a.onFinish, onClose: a.onClose, dirty, autosave: autosave.on }, markup);
  const toggleView = useCallback(() => setView((v) => (v === "thin" ? "preset" : "thin")), []);
  const arrange = useCallback((how: Arrange) => { if (st !== null) setSt({ ...st, session: arrangeSession(a.source, st.session, how) }); }, [st, setSt, a.source]);
  const fill = useEditFill(a.source, st, setSt);
  const shapes = useEditShapes(a.source, a.host, st, setSt);
  const isolate = useCallback(() => { if (st !== null) setSt({ ...st, session: toggleIsolate(st.session) }); }, [st, setSt]);
  useDimLocked(a.host, st, painted);
  useSelectedColor(a.source, st); // the colour bar shows the selected object's colour (2026-11-30)
  const onKey = useModeKeys({ leave, resolveLeave, go, close, toggleView, st, setSt, cut, arrange, shapes, isolate, edited, past: a.past });
  useEditorInput({ onPress: fill.onPress, host: a.host, margin: a.margin, pathEl: () => a.host.current?.shadowRoot?.querySelector("svg") ?? null, state: st, setState: setSt, onFinish: finish, pickPx, onKey });
  return { st, setSt, view, toggleView, leave, resolveLeave, go, finish, dirty, zoom, cut, fillSelected: fill.fillSelected, paintSelected: fill.paintSelected, shapes, isolate, autosave };
}
