// paintwrite.ts — the session's fills written into the file (2026-11-27): a
// recoloured shape gets its `fill`, a shape whose line was expanded or dropped
// gets `stroke="none"`, a shape whose areas changed gets its `fill-rule` (each
// in its `style` too, when that or a class could overrule the attribute); a
// shape the session added is a new `<path fill=… stroke="none">`, one split off
// or pasted (2026-11-29) a copy of the element it came from. Where each element
// stands is treewrite.ts's (2027-01-01). Nothing else in the file changes.

import { groupMark } from "./groups";
import type { PathModel } from "./model";
import { cachedPathTags, GEOMETRY, type PathTag } from "./svgdoc";
import { withTree } from "./treewrite";

/** How the drawing is written: `dOf` an added object's path data, `gone` the emptied shapes. */
export interface PaintJob { dOf: (owner: number) => string; gone?: readonly number[] }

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

/** The file's text with what the session set on its shapes, each in its own start tag. */
function withProps(markup: string, m: PathModel): string {
  const tags = cachedPathTags(markup);
  const set = [...propsByObject(m)].filter(([o]) => tags[o] !== undefined).sort(([a], [b]) => b - a);
  return set.reduce((out, [o, props]) => {
    const t = tags[o];
    const text = props.reduce((tag, [name, value]) => withProp(tag, name, value), markup.slice(t.start, t.end));
    return out.slice(0, t.start) + text + out.slice(t.end);
  }, markup);
}

/**
 * The element of an object the session made: a copy of the shape it is drawn
 * like, as `markup` (before the session's colours) has it, or a new fill.
 * `d` is its path data; an object with none is not written.
 */
export function madeTag(markup: string, m: PathModel, owner: number, d: string): string {
  const like = (m.adds ?? []).find((a) => a.owner === owner)?.like;
  const t = like === undefined ? undefined : cachedPathTags(markup)[like];
  return t === undefined ? addedTag(m, owner, d) : copiedTag({ tag: markup.slice(t.start, t.end), kind: t.kind }, m, owner, d);
}

/**
 * `markup` (its shapes already redrawn) with the session's fills, the objects
 * it made, without the shapes it emptied, every layer where the session has it.
 */
export function withPaint(markup: string, m: PathModel, job: PaintJob): string {
  const addedTag = (owner: number): string => { const d = job.dOf(owner); return d === "" ? "" : madeTag(markup, m, owner, d); };
  return withTree({ markup: withProps(markup, m), model: m, addedTag, gone: job.gone });
}
