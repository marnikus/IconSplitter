// liveorder.ts — the edit artboard shows the session's layers where they stand
// (2026-11-27; the whole tree 2027-01-01): a layer or group that was moved,
// dropped in another group or taken apart, and every object the session made.
// The drawing is put together by the SAME writer as Finish (treewrite.ts), from
// the file's own shapes, so what is seen is what is saved; the session's edits
// and colours are laid over it afterwards (useEditMode.ts, livepaint.ts). Only
// a change of the layers draws it anew; the editor's own marks stay.

import type { PathModel } from "../../lib/pathedit/model";
import { madeTag } from "../../lib/pathedit/paintwrite";
import { fileStack, stackOf } from "../../lib/pathedit/stack";
import { withTree } from "../../lib/pathedit/treewrite";
import { buildSvgPreview } from "../../lib/svgpreview";

/** What the editor itself draws into the artboard's <svg>: its controls and the cutter's highlights. */
const OWN = "[data-edit-overlay], [data-tail-mark]";
/** Which layers each drawn <svg> shows; one not named here shows the file's own. */
const shown = new WeakMap<Element, string>();

/** A start tag with the object's number on it, as a click reads it; `data-edit-new` on an object the session made. */
function numbered(tag: string, owner: number, made: boolean): string {
  return tag.replace(/^<([\w:.-]+)/, (_, name: string) => `<${name}${made ? ' data-edit-new=""' : ""} data-edit-path="${owner}"`);
}

/** The model without what the session set on its shapes: livepaint lays that over, so an undo can take it away again. */
const bare = (m: PathModel): PathModel => ({ subs: m.subs, tree: m.tree, adds: m.adds });

function drawing(source: string, m: PathModel): string {
  const made = new Set((m.adds ?? []).map((a) => a.owner));
  return withTree({ markup: source, model: m, addedTag: (o) => madeTag(source, bare(m), o, ""), mark: (tag, o) => numbered(tag, o, made.has(o)) });
}

/** Draws the layers anew when they are not the ones shown; true when it did (every shape is then as the file has it). */
export function liveOrder(root: ShadowRoot, source: string, model: PathModel): boolean {
  const svg = root.querySelector("svg");
  if (svg === null) return false;
  const now = JSON.stringify(stackOf(source, model));
  if (now === (shown.get(svg) ?? JSON.stringify(fileStack(source)))) return false;
  const art = buildSvgPreview(drawing(source, model));
  if (!art.ok) return false;
  const box = svg.ownerDocument.createElement("div");
  box.innerHTML = art.html;
  const own = Array.from(svg.children).filter((el) => el.matches(OWN));
  svg.replaceChildren(...Array.from(box.querySelector("svg")?.childNodes ?? []), ...own);
  shown.set(svg, now);
  return true;
}
