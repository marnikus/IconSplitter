// groups.ts — groups in edit mode (2026-11-28). Ctrl+G makes the selected
// shapes one group; Ctrl+Shift+G dissolves the groups of the selected shapes.
// Anything picked can be grouped (2026-11-29): a line or filled piece picked
// inside a bigger shape is first split off into an object of its own
// (split.ts), a line drawn in no object becomes one.
// A group is a selection unit: picking any member picks them all, with all
// their points, so the group moves, scales and turns as one. It lives in
// the session's model (`PathModel.groups`, always tidy: members sorted, groups
// sorted, two members at least), so Undo restores it. Finish writes it as a
// mark on each member's own element (`data-edit-group="<n>"`) — the elements
// stay where they are, so nothing about the drawing, the layer order or the
// file's own <g> elements changes — and a file's marked shapes are groups
// again when it is opened. Pure.

import type { AnchorRef, PathModel } from "./model";
import { commit, type EditSession } from "./session";
import { partsToRelease, pickedSubs, piecesOf, release } from "./split";
import { cachedPathTags } from "./svgdoc";

const MARK = "data-edit-group";
const MARK_ATTR = new RegExp(`\\s${MARK}\\s*=\\s*("([^"]*)"|'([^']*)')`);

/** Groups as the model keeps them: members sorted and unique, lone shapes dropped, groups in order. */
function tidy(groups: readonly (readonly number[])[]): number[][] {
  return groups.map((g) => [...new Set(g)].sort((a, b) => a - b)).filter((g) => g.length > 1).sort((a, b) => a[0] - b[0]);
}

/** The shapes selected with `owner`: its group's members, or itself alone. */
export function matesOf(m: PathModel, owner: number): number[] {
  return m.groups?.find((g) => g.includes(owner)) ?? [owner];
}

/** `objects` with every member of the groups they touch, each once, in first-seen order. */
export function withMates(m: PathModel, objects: readonly number[]): number[] {
  return [...new Set(objects.flatMap((o) => matesOf(m, o)))];
}

/** Every point of the group object `owner` is in — what a pick of one member selects — or null when it is in none. */
export function groupRefs(m: PathModel, owner: number | undefined): AnchorRef[] | null {
  const mates = owner === undefined ? [] : matesOf(m, owner);
  if (mates.length < 2) return null;
  return m.subs.flatMap((s, sub) => (s.owner !== undefined && mates.includes(s.owner) ? s.anchors.map((_, i) => ({ sub, i })) : []));
}

const sameGroups = (a: readonly number[][], b: readonly number[][]): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * Ctrl+G: everything picked (with the groups it is in) becomes one group; a
 * piece picked inside a bigger shape is split off first. One undo step. The
 * same session when fewer than two things are picked or nothing changes.
 */
export function groupSession(s: EditSession): EditSession {
  const subs = piecesOf(s.model, pickedSubs(s)).flat();
  const { model } = release(s.model, partsToRelease(s.model, subs, false));
  const owners = [...new Set(subs.map((k) => model.subs[k].owner))].filter((o): o is number => o !== undefined);
  const picked = withMates(model, owners);
  if (picked.length < 2) return s;
  const now = model.groups ?? [];
  const next = tidy([...now.filter((g) => !g.some((o) => picked.includes(o))), picked]);
  if (model === s.model && sameGroups(now, next)) return s;
  return { ...commit(s, { ...model, groups: next }), objects: picked };
}

/** Ctrl+Shift+G: every group a selected shape is in is dissolved; its shapes stay selected. */
export function ungroupSession(s: EditSession): EditSession {
  const now = s.model.groups ?? [];
  const next = now.filter((g) => !g.some((o) => s.objects.includes(o)));
  if (next.length === now.length) return s;
  return { ...commit(s, { ...s.model, groups: next }), objects: withMates(s.model, s.objects) };
}

/** The mark of the group a shape's element carries in `tag` (its start tag), or null. */
function markIn(tag: string): string | null {
  const m = MARK_ATTR.exec(tag);
  return m === null ? null : m[2] ?? m[3] ?? "";
}

/** The groups a file holds: its shapes that carry the same mark (a lone marked shape is no group). */
export function fileGroups(source: string): number[][] {
  const byMark = new Map<string, number[]>();
  for (const t of cachedPathTags(source)) {
    const mark = markIn(source.slice(t.start, t.end));
    if (mark !== null) byMark.set(mark, [...(byMark.get(mark) ?? []), t.index]);
  }
  return tidy([...byMark.values()]);
}

/** The mark object `owner` is written with: its group's number, or null. */
export function groupMark(m: PathModel, owner: number): string | null {
  const at = (m.groups ?? []).findIndex((g) => g.includes(owner));
  return at < 0 ? null : String(at + 1);
}

/** A start tag carrying `mark` (null = none) — an attribute only, never a style. */
function marked(tag: string, mark: string | null): string {
  const bare = tag.replace(MARK_ATTR, "");
  return mark === null ? bare : bare.replace(/^<([\w:.-]+)/, `<$1 ${MARK}="${mark}"`);
}

/**
 * `markup` (already redrawn and reordered) with each shape's group mark as the
 * model has it. `order[k]` is the object standing in the file's slot k.
 */
export function withGroupMarks(markup: string, m: PathModel, order: readonly number[]): string {
  const tags = cachedPathTags(markup);
  let out = markup;
  for (let k = tags.length - 1; k >= 0; k--) {
    const tag = markup.slice(tags[k].start, tags[k].end);
    const want = groupMark(m, order[k] ?? k);
    if (markIn(tag) === want) continue;
    out = out.slice(0, tags[k].start) + marked(tag, want) + out.slice(tags[k].end);
  }
  return out;
}
