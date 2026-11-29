// clipboard.ts — copy and paste in the SVG edit mode (2026-11-06), pure. Copy
// takes the selected anchors: each unbroken run of selected points along a
// subpath is one piece (a lone point is no line and is skipped); a closed
// subpath with every anchor selected stays a closed piece. A piece's ends lose
// the handles that pointed at segments left behind. Cut (2026-11-29) also takes
// the pieces out of the drawing: every segment between two picked neighbours
// goes, a picked end stays on what is left. Paste puts the pieces back exactly
// where they were copied, as ONE new object of their own (split.ts), and
// returns them as the new selection.

import { cloneModel, modeOf, nextIndex, type Anchor, type AnchorRef, type PathModel, type SubPath } from "./model";
import { openRun } from "./ops";
import { lookOf, release } from "./split";

/** The selected indices of one subpath in walking order (a closed one starts after an unselected point). */
function runsOf(sub: SubPath, chosen: Set<number>): number[][] {
  const n = sub.anchors.length;
  const idx = Array.from({ length: n }, (_, i) => i);
  const firstGap = idx.find((i) => !chosen.has(i));
  const order = sub.closed && firstGap !== undefined ? [...idx.slice(firstGap + 1), ...idx.slice(0, firstGap + 1)] : idx;
  const runs: number[][] = [[]];
  for (const i of order) {
    if (chosen.has(i)) runs[runs.length - 1].push(i);
    else runs.push([]);
  }
  return runs.filter((r) => r.length >= 2);
}

/** An open piece: its ends keep only the handles that point inside it. */
function openPiece(anchors: Anchor[]): SubPath {
  const copy = anchors.map((a) => ({ ...a, in: a.in && { ...a.in }, out: a.out && { ...a.out } }));
  copy[0].in = null;
  copy[copy.length - 1].out = null;
  copy[0].mode = modeOf(copy[0]);
  copy[copy.length - 1].mode = modeOf(copy[copy.length - 1]);
  return { anchors: copy, closed: false };
}

/** The pieces the selected anchors make; each remembers its object and how it is drawn. */
export function copyPieces(m: PathModel, refs: readonly AnchorRef[]): SubPath[] {
  return m.subs.flatMap((sub, s) => {
    const chosen = new Set(refs.filter((r) => r.sub === s).map((r) => r.i));
    if (chosen.size === 0) return [];
    const pieces = sub.closed && chosen.size === sub.anchors.length
      ? [{ anchors: cloneModel({ subs: [sub] }).subs[0].anchors, closed: true }]
      : runsOf(sub, chosen).map((run) => openPiece(run.map((i) => sub.anchors[i])));
    return pieces.map((p) => ({ ...sub, ...p }));
  });
}

/** What is left of one subpath when the segments between picked neighbours go. */
function keptRuns(sub: SubPath, chosen: ReadonlySet<number>): SubPath[] {
  const n = sub.anchors.length;
  const gone = (i: number): boolean => chosen.has(i) && chosen.has(nextIndex(sub, i) ?? -1);
  const cut = sub.anchors.findIndex((_, i) => gone(i));
  if (cut < 0) return [sub];
  const start = sub.closed ? cut + 1 : 0; // a closed line is walked from just after a removed segment
  const runs: Anchor[][] = [[]];
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n;
    runs[runs.length - 1].push(sub.anchors[i]);
    if (gone(i)) runs.push([]);
  }
  return runs.map((r) => openRun(r, sub.owner)).filter((r): r is SubPath => r !== null).map((r) => ({ ...sub, ...r }));
}

/** The model without the pieces `copyPieces` takes: a wholly picked subpath goes, a picked run leaves its two ends behind. */
export function cutPieces(m: PathModel, refs: readonly AnchorRef[]): PathModel {
  const subs = m.subs.flatMap((sub, s) => {
    const chosen = new Set(refs.filter((r) => r.sub === s).map((r) => r.i));
    if (chosen.size === 0) return [sub];
    return chosen.size === sub.anchors.length ? [] : keptRuns(sub, chosen);
  });
  return { subs };
}

/**
 * The pieces put back exactly where they were copied, as ONE new object drawn
 * like object `from` (a model that has no file shapes keeps them as plain
 * lines); the pasted anchors become the selection.
 */
export function pastePieces(m: PathModel, pieces: readonly SubPath[], from: number | undefined): { model: PathModel; selection: AnchorRef[]; owner: number | null } {
  const at = m.subs.length;
  const look = { ...lookOf(m, from), ...(from === undefined ? {} : { owner: from }) };
  const added = cloneModel({ subs: pieces.map((p) => ({ ...look, ...p, ...(from === undefined ? {} : { owner: from }) })) }).subs;
  const model: PathModel = { ...m, subs: [...m.subs, ...added] };
  const selection = added.flatMap((sub, k) => sub.anchors.map((_, i) => ({ sub: at + k, i })));
  if (m.count === undefined) return { model, selection, owner: null };
  const out = release(model, [added.map((_, k) => at + k)]);
  const owner = out.owners[0];
  // a pasted object is in no group, even when the one it is drawn like is
  const groups = out.model.groups?.map((g) => g.filter((o) => o !== owner)).filter((g) => g.length > 1);
  return { model: groups === undefined ? out.model : { ...out.model, groups }, selection, owner };
}
