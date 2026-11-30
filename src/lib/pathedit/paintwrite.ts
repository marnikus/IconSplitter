// paintwrite.ts — the session's fills written into the file (2026-11-27): a
// recoloured shape gets its `fill`, a shape whose line was expanded or dropped
// gets `stroke="none"`, a shape whose areas changed gets its `fill-rule` (each
// in its `style` too, when that or a class could overrule the attribute); a
// shape the session added becomes a new `<path fill=… stroke="none">` directly
// under the root <svg>, right after the top-level element holding the shape it
// sits above — or before the first drawn one when it sits under everything.
// A shape split off or pasted (2026-11-29) is a copy of the element it came
// from, written right after it; a shape left with no geometry is taken out.
// Nothing else in the file changes.

import { groupMark } from "./groups";
import { elementEnd } from "./layers";
import type { AddedFill, PathModel } from "./model";
import { blanked, cachedPathTags, GEOMETRY, type PathTag } from "./svgdoc";

/** How the fills are written: `order[k]` is the object in the file's slot k, `dOf` an added object's path data, `gone` the emptied shapes. */
export interface PaintJob { order: readonly number[]; dOf: (owner: number) => string; gone?: readonly number[] }

interface Edit { start: number; end: number; text: string; seq: number }
interface Span { start: number; end: number }

const ANY_TAG = /<(\/?)([a-zA-Z][\w:.-]*)([^>]*)>/g;

/** For each drawn shape: the span of the root's child element that holds it (or is it). */
function topSpans(markup: string): Span[] {
  const tags = cachedPathTags(markup);
  const text = blanked(markup);
  const out: Span[] = [];
  let depth = 0, next = 0, top: Span | null = null;
  ANY_TAG.lastIndex = 0;
  for (let m = ANY_TAG.exec(text); m !== null; m = ANY_TAG.exec(text)) {
    const end = m.index + m[0].length;
    if (m[1] === "/") { depth -= 1; if (depth === 1 && top !== null) top.end = end; continue; }
    if (depth === 1) top = { start: m.index, end };
    if (next < tags.length && m.index === tags[next].start && top !== null) { out[next] = top; next += 1; }
    if (!/\/\s*$/.test(m[3])) depth += 1;
  }
  return out;
}

const TAG_NAME = /^<([\w:.-]+)/;

/** The start tag's `style` carrying the property, when a style or a class could overrule the attribute. */
function withStyleProp(tag: string, name: string, value: string): string {
  const inStyle = new RegExp(`(\\sstyle\\s*=\\s*"[^"]*?)(?<![\\w-])${name}\\s*:[^;"]*`, "i");
  if (inStyle.test(tag)) return tag.replace(inStyle, `$1${name}:${value}`);
  if (!/\sclass\s*=/.test(tag)) return tag;
  return /\sstyle\s*=\s*"/.test(tag) ? tag.replace(/(\sstyle\s*=\s*")/, `$1${name}:${value};`) : tag.replace(TAG_NAME, `<$1 style="${name}:${value}"`);
}

/** A start tag with one presentation property set. */
function withProp(tag: string, name: string, value: string): string {
  const out = withStyleProp(tag, name, value);
  const attr = new RegExp(`\\s${name}\\s*=\\s*("[^"]*"|'[^']*')`);
  return attr.test(out) ? out.replace(attr, ` ${name}="${value}"`) : out.replace(TAG_NAME, `<$1 ${name}="${value}"`);
}

/** What the session set on each existing object: property name → value. */
function propsByObject(m: PathModel): Map<number, [string, string][]> {
  const out = new Map<number, [string, string][]>();
  const put = (o: number, name: string, value: string) => out.set(o, [...(out.get(o) ?? []), [name, value]]);
  for (const [o, color] of Object.entries(m.paint ?? {})) put(Number(o), "fill", color);
  for (const [o, rule] of Object.entries(m.rules ?? {})) put(Number(o), "fill-rule", rule);
  const off = new Set(m.nostroke ?? []);
  for (const o of off) put(o, "stroke", "none");
  for (const [o, color] of Object.entries(m.strokes ?? {})) if (!off.has(Number(o))) put(Number(o), "stroke", color); // line colour (2026-11-30)
  return out;
}

function addedTag(m: PathModel, owner: number, d: string): string {
  const evenodd = m.subs.some((s) => s.owner === owner && s.fillRule === "evenodd");
  const mark = groupMark(m, owner);
  const group = mark === null ? "" : ` data-edit-group="${mark}"`;
  return `<path${group} d="${d}" fill="${m.paint?.[owner] ?? "#000000"}"${evenodd ? ' fill-rule="evenodd"' : ""} stroke="none"/>`;
}

/** A copy of file shape `like`'s start tag for the new object `owner`: a <path> with its own `d`, no id, its own group mark and fills. */
function copiedTag(like: { tag: string; kind: PathTag["kind"] }, m: PathModel, owner: number, d: string): string {
  let rest = like.tag.replace(TAG_NAME, "").replace(/\/?\s*>$/, "");
  for (const name of [...GEOMETRY[like.kind], "id", "data-edit-group"]) rest = rest.replace(new RegExp(`\\s${name}\\s*=\\s*("[^"]*"|'[^']*')`), "");
  const mark = groupMark(m, owner);
  const tag = `<path${mark === null ? "" : ` data-edit-group="${mark}"`} d="${d}"${rest}/>`;
  return (propsByObject(m).get(owner) ?? []).reduce((t, [name, value]) => withProp(t, name, value), tag);
}

/** The changed shapes' start tags, as edits (an emptied shape has none: it goes). */
function tagEdits(markup: string, m: PathModel, job: PaintJob): Edit[] {
  const tags = cachedPathTags(markup);
  return [...propsByObject(m)].flatMap(([o, props]) => {
    const t = tags[job.order.indexOf(o)];
    if (t === undefined || job.gone?.includes(o)) return [];
    const text = props.reduce((tag, [name, value]) => withProp(tag, name, value), markup.slice(t.start, t.end));
    return [{ start: t.start, end: t.end, text, seq: 0 }];
  });
}

/** The emptied shapes' whole elements, as removals. */
function goneEdits(markup: string, job: PaintJob): Edit[] {
  const tags = cachedPathTags(markup);
  const text = blanked(markup);
  return (job.gone ?? []).flatMap((o) => {
    const t = tags[job.order.indexOf(o)];
    return t === undefined ? [] : [{ start: t.start, end: elementEnd(text, t), text: "", seq: 0 }];
  });
}

interface Places { markup: string; tags: readonly PathTag[]; text: string; spans: Span[]; bottom: number }

/** The file slot an object stands in (-1 for none). */
const slotOf = (job: PaintJob) => (o: number | null | undefined): number => (o === null || o === undefined ? -1 : job.order.indexOf(o));

/** Where a Fill-tool shape above `above` goes: after that shape's top-level element, or under everything. */
function fillPlace(at: Places, slot: (o: number | null) => number, above: number | null): number {
  return above === null ? at.bottom : at.spans[slot(above)]?.end ?? at.bottom;
}

/** One added shape as an insert: a copy of the element it is drawn like, or a new fill — right after its `above` shape, or right before its `under` one. */
function addEdit(m: PathModel, job: PaintJob, at: Places, a: AddedFill): Omit<Edit, "seq"> | null {
  const d = job.dOf(a.owner);
  if (d === "") return null;
  const slot = slotOf(job);
  const like = at.tags[slot(a.like)];
  if (like !== undefined) {
    const start = at.tags[slot(a.under)]?.start ?? elementEnd(at.text, at.tags[slot(a.above)] ?? like);
    return { start, end: start, text: copiedTag({ tag: at.markup.slice(like.start, like.end), kind: like.kind }, m, a.owner, d) };
  }
  const start = at.spans[slot(a.under)]?.start ?? fillPlace(at, slot, a.above);
  return start < 0 ? null : { start, end: start, text: addedTag(m, a.owner, d) };
}

/** The added shapes, as inserts. */
function addEdits(markup: string, m: PathModel, job: PaintJob): Edit[] {
  const spans = topSpans(markup);
  const at: Places = { markup, tags: cachedPathTags(markup), text: blanked(markup), spans, bottom: spans[0]?.start ?? markup.search(/<\/svg\s*>\s*$/i) };
  return (m.adds ?? []).flatMap((a, seq) => {
    const edit = addEdit(m, job, at, a);
    return edit === null ? [] : [{ ...edit, seq: seq + 1 }];
  });
}

/**
 * `markup` (already redrawn and reordered) with the model's fills, the shapes
 * the session made, and without the shapes it emptied.
 */
export function withPaint(markup: string, m: PathModel, job: PaintJob): string {
  const edits = [...tagEdits(markup, m, job), ...goneEdits(markup, job), ...addEdits(markup, m, job)];
  if (edits.length === 0) return markup;
  // back to front; at one place a tag is rewritten before anything is put in front of it, and the
  // later-added shape is written first, so it ends up after (above) the earlier one
  edits.sort((x, y) => y.start - x.start || (y.end - y.start) - (x.end - x.start) || y.seq - x.seq);
  let out = markup;
  for (const e of edits) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}
