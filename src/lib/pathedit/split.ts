// split.ts — one object into several, several into one (2026-11-29). A file
// shape (`<path>`, …) is ONE object however many lines or filled pieces it
// holds, so picking one of its lines shows the anchors of them all. Split takes
// the picked pieces out into objects of their own (an object picked whole falls
// apart into all its pieces); Combine puts everything picked into one object.
// A split-off object is written as a copy of the element it came from, right
// after it (`AddedFill.like`), so it looks exactly as before. Each is one undo
// step. Pure.

import { pieceAnchors } from "./fill";
import type { AddedFill, PathModel, SubPath } from "./model";
import { commit, record, type EditSession } from "./session";

type Look = Pick<SubPath, "fillRule" | "paints" | "halfStroke">;

const unique = <T>(list: readonly T[]): T[] => [...new Set(list)];

/** The number a new object gets: above every shape of the file and every object the session made. */
export function nextOwner(m: PathModel): number {
  const used = [...m.subs.map((s) => s.owner ?? -1), ...(m.adds ?? []).map((a) => a.owner)];
  return Math.max(m.count ?? 0, ...used.map((o) => o + 1));
}

/** How object `owner`'s subpaths fill and how wide their pen is (nothing for an object with no subpath). */
export function lookOf(m: PathModel, owner: number | undefined): Look {
  const s = owner === undefined ? undefined : m.subs.find((x) => x.owner === owner);
  if (s === undefined) return {};
  return { ...(s.fillRule ? { fillRule: s.fillRule } : {}), ...(s.paints === false ? { paints: false } : {}), ...(s.halfStroke ? { halfStroke: s.halfStroke } : {}) };
}

/**
 * The subpaths the selection stands for: all of a selected object none of whose
 * points is picked, else the ones with a picked point (drawn lines of no object too).
 */
export function pickedSubs(s: EditSession): number[] {
  const touched = new Set(s.selection.map((r) => r.sub));
  const partly = new Set([...touched].map((k) => s.model.subs[k]?.owner));
  const whole = (o: number | undefined): boolean => o !== undefined && s.objects.includes(o) && !partly.has(o);
  return s.model.subs.flatMap((sub, k) => (touched.has(k) || whole(sub.owner) ? [k] : []));
}

/** The pieces the subpaths `subs` are part of — a line alone, a fill with its holes — each as subpath numbers. */
export function piecesOf(m: PathModel, subs: readonly number[]): number[][] {
  const done = new Set<number>();
  const out: number[][] = [];
  for (const k of subs) {
    if (done.has(k)) continue;
    const piece = unique([k, ...pieceAnchors(m, k).map((r) => r.sub)]).sort((a, b) => a - b);
    for (const x of piece) done.add(x);
    out.push(piece);
  }
  return out;
}

/** A line drawn in no object is written like the file's first line shape, else its first shape with a line, else its first shape. */
function defaultLike(m: PathModel): number | undefined {
  const count = m.count ?? 0;
  const ofFile = m.subs.filter((s) => s.owner !== undefined && s.owner < count);
  const line = ofFile.find((s) => s.paints === false) ?? ofFile.find((s) => (s.halfStroke ?? 0) > 0);
  return line?.owner ?? (count > 0 ? 0 : undefined);
}

/** How the new object `owner`, taken out of object `from`, is written: a copy of that shape's element, or of the Fill-tool shape it was. */
function addFor(m: PathModel, owner: number, from: number | undefined): AddedFill {
  const src = (m.adds ?? []).find((a) => a.owner === from);
  if (src !== undefined && src.like === undefined) return { owner, above: src.above, own: true };
  const like = src?.like ?? from ?? defaultLike(m);
  return like === undefined ? { owner, above: null, own: true } : { owner, above: like, own: true, like };
}

/** The new object keeps what the session set on the one it came from: its colour, fill rule, "no line" and group. */
function withSetLooks(m: PathModel, owner: number, from: number | undefined): PathModel {
  if (from === undefined) return m;
  const out: PathModel = { ...m };
  for (const key of ["paint", "rules", "strokes"] as const) {
    const set = m[key] as Record<number, string> | undefined;
    if (set?.[from] !== undefined) Object.assign(out, { [key]: { ...set, [owner]: set[from] } });
  }
  if (m.nostroke?.includes(from)) out.nostroke = [...m.nostroke, owner];
  if (m.groups?.some((g) => g.includes(from))) out.groups = m.groups.map((g) => (g.includes(from) ? [...g, owner] : g));
  return out;
}

/**
 * Each part (subpaths of one object, or drawn lines of none) becomes a new
 * object. The subpaths keep their places in the model, so anchor picks stay valid.
 */
export function release(m: PathModel, parts: readonly (readonly number[])[]): { model: PathModel; owners: number[] } {
  let model = m;
  const owners: number[] = [];
  for (const part of parts) {
    const owner = nextOwner(model);
    const from = model.subs[part[0]]?.owner;
    const add = addFor(model, owner, from);
    const look = from === undefined ? lookOf(model, add.like) : {};
    const subs = model.subs.map((s, k) => (part.includes(k) ? { ...look, ...s, owner } : s));
    model = withSetLooks({ ...model, subs, adds: [...(model.adds ?? []), add] }, owner, from);
    owners.push(owner);
  }
  return { model, owners };
}

/** How many subpaths each object has. */
function subCounts(m: PathModel, subs: readonly number[]): Map<number | undefined, number> {
  const out = new Map<number | undefined, number>();
  for (const k of subs) out.set(m.subs[k].owner, (out.get(m.subs[k].owner) ?? 0) + 1);
  return out;
}

/**
 * The pieces to take out of their objects, given the picked subpaths: every
 * picked piece of an object that keeps another one, and every drawn line. An
 * object picked whole stays one object — unless `apart`: then it keeps its
 * first piece and the others go.
 */
export function partsToRelease(m: PathModel, picked: readonly number[], apart: boolean): number[][] {
  const pieces = piecesOf(m, picked);
  const all = subCounts(m, m.subs.map((_, k) => k));
  const taken = subCounts(m, pieces.flat());
  const kept = new Set<number>();
  return pieces.filter((p) => {
    const o = m.subs[p[0]].owner;
    if (o === undefined || taken.get(o) !== all.get(o)) return true;
    if (!apart || kept.has(o)) return apart;
    kept.add(o);
    return false;
  });
}

/**
 * Split: the picked pieces become objects of their own, and stay the selected
 * ones (what is left of their old object is not). The same session when there
 * is nothing to split.
 */
export function splitSession(s: EditSession): EditSession {
  const picked = pickedSubs(s);
  const parts = partsToRelease(s.model, picked, true);
  if (parts.length === 0) return s;
  const { model } = release(s.model, parts);
  const objects = unique(picked.map((k) => model.subs[k].owner)).filter((o): o is number => o !== undefined);
  return { ...commit(s, model), objects };
}

/** The model's groups without the objects that have no subpath left. */
function liveGroups(m: PathModel): Pick<PathModel, "groups"> {
  if (m.groups === undefined) return {};
  const alive = new Set(m.subs.map((x) => x.owner));
  return { groups: m.groups.map((g) => g.filter((o) => alive.has(o))).filter((g) => g.length > 1) };
}

/** Everything picked put into object `target`, drawn as it is drawn. */
function gathered(m: PathModel, picked: ReadonlySet<number>, target: number): PathModel {
  const look = lookOf(m, target);
  const subs = m.subs.map((x, k) => (picked.has(k) && x.owner !== target ? { anchors: x.anchors, closed: x.closed, owner: target, ...look } : x));
  return { ...m, subs, ...liveGroups({ ...m, subs }) };
}

/**
 * Combine: everything picked becomes ONE object — the first picked shape of
 * the file takes the others' lines and fills (their emptied elements are not
 * written). The same session when one object, or nothing, is picked.
 */
export function combineSession(s: EditSession): EditSession {
  const picked = pickedSubs(s);
  const owners = unique(picked.map((k) => s.model.subs[k].owner));
  if (owners.length < 2) return s;
  const named = owners.filter((o): o is number => o !== undefined);
  const model = gathered(s.model, new Set(picked), Math.min(...named));
  const alive = new Set(model.subs.map((x) => x.owner));
  return { ...record(s, model), objects: unique([...s.objects, Math.min(...named)]).filter((o) => alive.has(o)) };
}
