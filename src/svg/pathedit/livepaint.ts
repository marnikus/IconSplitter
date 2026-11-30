// livepaint.ts — the edit artboard shows the session's fills (2026-11-27): a
// recoloured shape gets the colour (its own is put back when an undo takes the
// fill away), and every shape the Fill tool added is drawn as a real element
// under the root <svg>, in the place Finish will write it — just above the
// shape it sits over, or under everything. A shape split off or pasted
// (2026-11-29) is a copy of the element it came from, drawn right after it.
// What is seen is what is saved.

import type { AddedFill, PathModel } from "../../lib/pathedit/model";

const NEW = "data-edit-new";
const KEPT = "data-edit-keep";
const SVG_NS = "http://www.w3.org/2000/svg";
type Styled = Element & { style: CSSStyleDeclaration };

/** What the session set on object `o`: a property is absent when the shape keeps its own. */
function looksOf(model: PathModel, o: number): [string, string | undefined][] {
  return [["fill", model.paint?.[o]], ["stroke", model.nostroke?.includes(o) ? "none" : model.strokes?.[o]], ["fill-rule", model.rules?.[o]]];
}

/** One property of a drawn shape: the session's value on it, or its own back. */
function setLook(el: Styled, name: string, value: string | undefined): void {
  const kept = `${KEPT}-${name}`;
  if (value !== undefined) {
    if (!el.hasAttribute(kept)) el.setAttribute(kept, el.style.getPropertyValue(name));
    el.style.setProperty(name, value, "important");
    return;
  }
  if (!el.hasAttribute(kept)) return;
  const own = el.getAttribute(kept) ?? "";
  if (own === "") el.style.removeProperty(name); else el.style.setProperty(name, own);
  el.removeAttribute(kept);
}

/** Each existing shape: the session's colour, "no line" and fill rule on it, or its own back. */
function recolour(root: ShadowRoot, model: PathModel): void {
  for (const el of Array.from(root.querySelectorAll(`[data-edit-path]:not([${NEW}])`)) as Styled[]) {
    if (el.closest("[data-edit-overlay]") !== null) continue;
    for (const [name, value] of looksOf(model, Number(el.getAttribute("data-edit-path")))) setLook(el, name, value);
  }
}

/** The root's child that holds `el` (or is it). */
function topChild(svg: Element, el: Element | null): Element | null {
  let cur = el;
  while (cur !== null && cur.parentElement !== svg) cur = cur.parentElement;
  return cur;
}

const shapeEl = (svg: Element, owner: number | null | undefined): Element | null =>
  (owner === null || owner === undefined ? null : svg.querySelector(`[data-edit-path="${owner}"]:not([${NEW}])`));

/** Puts an added shape where it belongs: after its `above` shape's top-level element and the added ones already there, before its `under` one, or before the first drawn shape. */
function place(svg: Element, el: Element, a: AddedFill): void {
  el.remove();
  const under = topChild(svg, shapeEl(svg, a.under));
  if (under !== null) { svg.insertBefore(el, under); return; }
  if (a.above === null) {
    svg.insertBefore(el, topChild(svg, svg.querySelector(`[data-edit-path]:not([${NEW}])`)));
    return;
  }
  let ref = topChild(svg, svg.querySelector(`[data-edit-path="${a.above}"]`))?.nextElementSibling ?? null;
  while (ref !== null && ref.hasAttribute(NEW)) ref = ref.nextElementSibling;
  svg.insertBefore(el, ref);
}

/** The drawn file shape an added one copies, or null (a Fill-tool shape copies none). */
function likeEl(svg: Element, a: AddedFill): Styled | null {
  return a.like === undefined ? null : svg.querySelector(`[data-edit-path="${a.like}"]:not([${NEW}])`);
}

/** The attributes a copy does not take: the geometry, the id and the editor's own marks. */
const NOT_COPIED = new Set(["d", "id", "cx", "cy", "r", "rx", "ry", "x", "y", "width", "height", "x1", "y1", "x2", "y2", "points"]);

/** A <path> drawn like `like`: its attributes, with its OWN look where the session changed that one's. */
function copyOf(like: Styled): Styled {
  const el = like.ownerDocument.createElementNS(SVG_NS, "path") as unknown as Styled;
  for (const at of Array.from(like.attributes)) {
    if (!NOT_COPIED.has(at.name) && !at.name.startsWith("data-edit-")) el.setAttribute(at.name, at.value);
  }
  for (const name of ["fill", "stroke", "fill-rule"]) {
    const own = like.getAttribute(`${KEPT}-${name}`);
    if (own === "") el.style.removeProperty(name); else if (own !== null) el.style.setProperty(name, own);
  }
  return el;
}

function addedEl(svg: Element, a: AddedFill, kept: Element | undefined): Element {
  const found = kept ?? svg.querySelector(`[${NEW}][data-edit-path="${a.owner}"]`);
  if (found !== null) return found;
  const like = likeEl(svg, a);
  const el = like === null ? svg.ownerDocument.createElementNS(SVG_NS, "path") : copyOf(like);
  el.setAttribute(NEW, "");
  el.setAttribute("data-edit-path", String(a.owner));
  if (like === null) el.setAttribute("stroke", "none");
  return el;
}

/** A copy goes right after the shape it stands on (and the added ones already there) — or right before the one it is under. */
function placeBy(svg: Element, like: Element, el: Element, a: AddedFill): void {
  el.remove();
  const under = shapeEl(svg, a.under);
  if (under !== null) { under.parentNode?.insertBefore(el, under); return; }
  const on = shapeEl(svg, a.above) ?? like;
  let ref = on.nextElementSibling;
  while (ref !== null && ref.hasAttribute(NEW)) ref = ref.nextElementSibling;
  on.parentNode?.insertBefore(el, ref);
}

/** A Fill-tool shape's own colour and rule. */
function fillLook(el: Element, model: PathModel, owner: number): void {
  el.setAttribute("fill", model.paint?.[owner] ?? "#000000");
  if (model.subs.some((s) => s.owner === owner && s.fillRule === "evenodd")) el.setAttribute("fill-rule", "evenodd");
}

/** One added shape drawn: its outline, colour and (when asked or new) its place. */
function drawAdded(svg: Element, model: PathModel, a: AddedFill, as: { d: string; placeIt: boolean; kept?: Element }): void {
  const el = addedEl(svg, a, as.kept);
  const like = likeEl(svg, a);
  el.setAttribute("d", as.d);
  if (like === null) fillLook(el, model, a.owner);
  else for (const [name, value] of looksOf(model, a.owner)) setLook(el as Styled, name, value);
  if (!as.placeIt && el.parentNode !== null) return;
  if (like === null) place(svg, el, a); else placeBy(svg, like, el, a);
}

/** Removes the added shapes the model no longer has (an undo). */
function dropStale(svg: Element, adds: readonly AddedFill[]): void {
  const wanted = new Set(adds.map((a) => String(a.owner)));
  for (const el of Array.from(svg.querySelectorAll(`[${NEW}]`))) if (!wanted.has(el.getAttribute("data-edit-path") ?? "")) el.remove();
}

/** Every added shape taken out of the drawing, by object number. */
function lifted(svg: Element): Map<string, Element> {
  const out = new Map<string, Element>();
  for (const el of Array.from(svg.querySelectorAll(`[${NEW}]`))) { out.set(el.getAttribute("data-edit-path") ?? "", el); el.remove(); }
  return out;
}

/**
 * Brings the drawn icon in step with the model's fills. `full` is false when
 * only anchors moved: then just the added shapes' outlines are refreshed.
 */
export function livePaint(root: ShadowRoot, model: PathModel, dOf: (owner: number) => string, full: boolean): void {
  const svg = root.querySelector("svg");
  if (svg === null) return;
  const adds = model.adds ?? [];
  if (full) { recolour(root, model); dropStale(svg, adds); }
  const kept = full ? lifted(svg) : null; // all taken out, then put back bottom to top: each lands above the ones before it
  for (const a of adds) drawAdded(svg, model, a, { d: dOf(a.owner), placeIt: full, kept: kept?.get(String(a.owner)) });
}
