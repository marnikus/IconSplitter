// pathedit_groups.test.ts — groups in edit mode (2026-11-28): Ctrl+G makes the
// selected shapes one group, Ctrl+Shift+G dissolves the groups of the selected
// shapes. A click on any member selects the whole group (Shift+click adds or
// removes it whole, a box that touches one member takes them all). A group is
// one undo step, is written by Finish as a mark on its shapes, and is a group
// again when the file is opened.
import { describe, expect, it } from "vitest";
import { editorState, pointerDown, pointerMove, pointerUp, type EditorState, type PointerInput } from "../src/lib/pathedit/gesture";
import { fileGroups, groupSession, matesOf } from "../src/lib/pathedit/groups";
import { IDENTITY } from "../src/lib/pathedit/model";
import { hasDirtyObjects, loadObjects, writeObjects } from "../src/lib/pathedit/objects";
import { newSession, redoSession, undoSession } from "../src/lib/pathedit/session";
import { ungroupSession } from "../src/lib/pathedit/ungroup";
import { modalKeyAction } from "../src/svg/pathedit/hotkeys";

const sq = (x: number, fill: string, extra = "") => `<path fill="${fill}"${extra} d="M${x} 0L${x + 20} 0L${x + 20} 20L${x} 20Z"/>`;
/** Four squares side by side, 10 apart: red 0, green 1, blue 2, black 3. */
const SRC = `<svg viewBox="0 0 200 100">${sq(0, "red")}${sq(30, "green")}${sq(60, "blue")}${sq(90, "black")}</svg>`;
const I = [IDENTITY, IDENTITY, IDENTITY, IDENTITY];
const start = (objects: number[], src = SRC): EditorState => editorState(newSession(loadObjects(src, I), objects));
const at = (x: number, y: number, more: Partial<PointerInput> = {}): PointerInput => ({ p: { x, y }, ctrl: false, alt: false, shift: false, unitsPerPx: 1, ...more });
const click = (st: EditorState, input: PointerInput): EditorState => pointerUp(pointerDown(st, input));
const sorted = (list: number[]) => [...list].sort((a, b) => a - b);
const marks = (markup: string) => [...markup.matchAll(/<path[^>]*>/g)].map((m) => /data-edit-group="([^"]*)"/.exec(m[0])?.[1] ?? null);

describe("Ctrl+G — grouping the selected shapes", () => {
  it("makes one group of the selected shapes, as one undo step", () => {
    const s = groupSession(start([0, 2]).session);
    expect(s.model.groups).toEqual([[0, 2]]);
    expect(sorted(s.objects)).toEqual([0, 2]);
    expect(undoSession(s).model.groups ?? []).toEqual([]);
    expect(redoSession(undoSession(s)).model.groups).toEqual([[0, 2]]);
  });

  it("needs two shapes: one shape or none changes nothing", () => {
    const one = start([1]).session;
    expect(groupSession(one)).toBe(one);
    const none = start([]).session;
    expect(groupSession(none)).toBe(none);
  });

  it("grouping grouped shapes with more makes ONE bigger group", () => {
    const a = groupSession(start([0, 1]).session);
    const b = groupSession({ ...a, objects: [1, 3] });
    expect(b.model.groups).toEqual([[0, 1, 3]]);
  });

  it("grouping what is already exactly one group changes nothing", () => {
    const a = groupSession(start([0, 1]).session);
    expect(groupSession(a)).toBe(a);
  });

  it("an edit of the shapes keeps the group", () => {
    const st = editorState(groupSession(start([0, 1]).session));
    const moved = pointerUp(pointerMove(pointerDown(st, at(0, 0)), at(3, 4)));
    expect(moved.session.model.groups).toEqual([[0, 1]]);
  });
});

describe("Ctrl+Shift+G — ungrouping", () => {
  it("dissolves every group a selected shape is in, and keeps the shapes selected", () => {
    const g = groupSession({ ...groupSession(start([0, 1]).session), objects: [2, 3] });
    expect(g.model.groups).toEqual([[0, 1], [2, 3]]);
    const u = ungroupSession({ ...g, objects: [0, 1] }, SRC);
    expect(u.model.groups).toEqual([[2, 3]]);
    expect(sorted(u.objects)).toEqual([0, 1]);
    expect(undoSession(u).model.groups).toEqual([[0, 1], [2, 3]]);
  });

  it("changes nothing when no selected shape is grouped", () => {
    const s = start([0, 1]).session;
    expect(ungroupSession(s, SRC)).toBe(s);
  });
});

describe("selecting a grouped shape selects its group", () => {
  const grouped = () => editorState({ ...groupSession(start([0, 1]).session), objects: [] });

  it("a click on one member selects every member", () => {
    const st = click(grouped(), at(10, 10, { target: 0 }));
    expect(sorted(st.session.objects)).toEqual([0, 1]);
  });

  it("a click on a shape outside the group selects only that shape", () => {
    const st = click(grouped(), at(70, 10, { target: 2 }));
    expect(st.session.objects).toEqual([2]);
  });

  it("Shift+click adds the whole group, and removes it whole again", () => {
    const withBlue = click(grouped(), at(70, 10, { target: 2 }));
    const added = click(withBlue, at(40, 10, { target: 1, shift: true }));
    expect(sorted(added.session.objects)).toEqual([0, 1, 2]);
    const removed = click(added, at(10, 10, { target: 0, shift: true }));
    expect(removed.session.objects).toEqual([2]);
  });

  it("a box that touches one member takes the whole group", () => {
    // the box covers only red's left corners
    const st = pointerUp(pointerMove(pointerDown(grouped(), at(-5, -5)), at(2, 25)));
    expect(sorted(st.session.objects)).toEqual([0, 1]);
  });

  it("matesOf: a grouped shape's mates, an ungrouped shape alone", () => {
    const m = grouped().session.model;
    expect(matesOf(m, 1)).toEqual([0, 1]);
    expect(matesOf(m, 3)).toEqual([3]);
  });
});

describe("groups in the file", () => {
  it("Finish marks the grouped shapes and leaves the others untouched", () => {
    const s = groupSession(start([0, 2]).session);
    expect(hasDirtyObjects(s)).toBe(true);
    const out = writeObjects(SRC, s, I) as string;
    expect(marks(out)).toEqual(["1", null, "1", null]);
    expect(out).toContain(sq(30, "green"));
    expect(out).toContain(sq(90, "black"));
  });

  it("a file's marked shapes are groups again when it is opened", () => {
    const out = writeObjects(SRC, groupSession(start([0, 2]).session), I) as string;
    expect(fileGroups(out)).toEqual([[0, 2]]);
    const reopened = start([], out);
    expect(reopened.session.model.groups).toEqual([[0, 2]]);
    expect(hasDirtyObjects(reopened.session)).toBe(false);
    expect(sorted(click(reopened, at(70, 10, { target: 2 })).session.objects)).toEqual([0, 2]);
  });

  it("ungrouping a file's group removes its marks", () => {
    const out = writeObjects(SRC, groupSession(start([0, 2]).session), I) as string;
    const u = ungroupSession({ ...start([], out).session, objects: [0] }, out);
    const back = writeObjects(out, u, I) as string;
    expect(marks(back)).toEqual([null, null, null, null]);
    expect(back).toBe(SRC);
  });

  it("two groups get two different marks", () => {
    const a = groupSession(start([0, 1]).session);
    const b = groupSession({ ...a, objects: [2, 3] });
    const got = marks(writeObjects(SRC, b, I) as string);
    expect(got[0]).toBe(got[1]);
    expect(got[2]).toBe(got[3]);
    expect(got[0]).not.toBe(got[2]);
    expect(got.every((m) => m !== null)).toBe(true);
  });

  it("a lone marked shape in a file is no group", () => {
    const lone = `<svg>${sq(0, "red", ' data-edit-group="1"')}${sq(30, "green")}</svg>`;
    expect(fileGroups(lone)).toEqual([]);
  });

  it("a mark never ends up in a style, even on a shape with a class", () => {
    const src = `<svg>${sq(0, "red", ' class="a" style="fill:red"')}${sq(30, "green")}</svg>`;
    const out = writeObjects(src, groupSession(start([0, 1], src).session), I) as string;
    expect(out).toContain('style="fill:red"');
    expect(marks(out)).toEqual(["1", "1"]);
  });
});

describe("grouping what is picked INSIDE one shape (2026-11-29)", () => {
  // one <path> holding three lines, drawn by its pen only, inside a moved <g>; and a second line shape
  const LINES = '<svg viewBox="0 0 100 100" fill="none" stroke="#000" stroke-width="2"><g transform="translate(10 0)"><path id="a" class="k" d="M0 0L20 0M0 10L20 10M0 20L20 20"/></g><path d="M0 40L20 40"/></svg>';
  const T = { ...IDENTITY, e: 10 };
  const lines = () => editorState(newSession(loadObjects(LINES, [T, IDENTITY]), []));
  /** A press at a fine zoom, so that the selection box's own handles are not under it. */
  const on = (x: number, y: number, more: Partial<PointerInput> = {}) => at(x, y, { unitsPerPx: 0.1, ...more });
  /** The first two lines of the one path, picked by a click and a Shift+click on them. */
  const twoLines = () => click(click(lines(), on(20, 0)), on(20, 10, { shift: true }));

  it("two lines of ONE path are picked as one object — and still group", () => {
    const st = twoLines();
    expect(st.session.objects).toEqual([0]);
    const s = groupSession(st.session);
    expect(s.model.groups).toEqual([[2, 3]]);
    expect(s.model.subs.map((x) => x.owner)).toEqual([2, 3, 0, 1]);
    expect(undoSession(s).model.subs.map((x) => x.owner)).toEqual([0, 0, 0, 1]);
  });

  it("a click on one grouped line picks the group with all its points, and not the line left behind", () => {
    const st = click({ ...editorState(groupSession(twoLines().session)), session: { ...groupSession(twoLines().session), objects: [], selection: [] } }, on(20, 10));
    expect(sorted(st.session.objects)).toEqual([2, 3]);
    expect(st.session.selection.map((r) => r.sub).sort()).toEqual([0, 0, 1, 1]);
  });

  it("Finish writes each grouped line as a copy of its shape, right after it, marked; the file opens grouped", () => {
    const out = writeObjects(LINES, groupSession(twoLines().session), [T, IDENTITY]) as string;
    expect(out).toBe('<svg viewBox="0 0 100 100" fill="none" stroke="#000" stroke-width="2"><g transform="translate(10 0)"><path id="a" class="k" d="M0 20L20 20"/>'
      + '<path data-edit-group="1" d="M0 0L20 0" class="k"/><path data-edit-group="1" d="M0 10L20 10" class="k"/></g><path d="M0 40L20 40"/></svg>');
    expect(loadObjects(out, [T, T, T, IDENTITY]).groups).toEqual([[1, 2]]);
  });

  it("a line of one shape groups with another whole shape; a line drawn in no object becomes one", () => {
    const mixed = click(click(lines(), on(20, 0)), on(10, 40, { shift: true }));
    expect(groupSession(mixed.session).model.groups).toEqual([[1, 2]]);
    const base = lines().session;
    const drawn = { ...base, model: { ...base.model, subs: [...base.model.subs, { anchors: base.model.subs[3].anchors.map((a) => ({ ...a, y: 60 })), closed: false }] } };
    const s = groupSession({ ...drawn, objects: [1], selection: [{ sub: 4, i: 0 }, { sub: 4, i: 1 }] });
    expect(s.model.groups).toEqual([[1, 2]]);
    expect(s.model.subs[4]).toMatchObject({ owner: 2, paints: false });
  });
});

describe("the keys", () => {
  const key = (k: string, shift = false) => modalKeyAction({ key: k, ctrlKey: true, metaKey: false, shiftKey: shift, altKey: false });
  it("Ctrl+G groups, Ctrl+Shift+G ungroups", () => {
    expect(key("g")).toBe("group");
    expect(key("G", true)).toBe("ungroup");
  });
});
