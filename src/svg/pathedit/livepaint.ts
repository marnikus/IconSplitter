// livepaint.ts — the edit artboard shows the session's fills (2026-11-27): a
// recoloured shape gets the colour (its own is put back when an undo takes the
// fill away), and an object the session made — filled, split off or pasted —
// its outline and its look. Where each one stands is liveorder.ts's. What is
// seen is what is saved.

import type { AddedFill, PathModel } from "../../lib/pathedit/model";

const NEW = "data-edit-new";
const KEPT = "data-edit-keep";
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

/** A Fill-tool shape's own colour and rule. */
function fillLook(el: Element, model: PathModel, owner: number): void {
  el.setAttribute("fill", model.paint?.[owner] ?? "#000000");
  if (model.subs.some((s) => s.owner === owner && s.fillRule === "evenodd")) el.setAttribute("fill-rule", "evenodd");
}

/** One object the session made: its outline and its look. */
function drawMade(svg: Element, model: PathModel, a: AddedFill, d: string): void {
  const el = svg.querySelector(`[${NEW}][data-edit-path="${a.owner}"]`);
  if (el === null) return;
  el.setAttribute("d", d);
  if (a.like === undefined) fillLook(el, model, a.owner);
  else for (const [name, value] of looksOf(model, a.owner)) setLook(el as Styled, name, value);
}

/**
 * Brings the drawn icon in step with the model's fills. `full` is false when
 * only anchors moved: then just the made objects' outlines are refreshed.
 */
export function livePaint(root: ShadowRoot, model: PathModel, dOf: (owner: number) => string, full: boolean): void {
  const svg = root.querySelector("svg");
  if (svg === null) return;
  if (full) recolour(root, model);
  for (const a of model.adds ?? []) drawMade(svg, model, a, dOf(a.owner));
}
