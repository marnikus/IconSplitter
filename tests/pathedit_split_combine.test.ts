// pathedit_split_combine.test.ts — what is an object in edit mode (2026-11-29).
// A file shape is ONE object however many lines or filled pieces it holds.
// Split takes the picked pieces out into objects of their own (an object picked
// whole falls apart into its pieces), Combine puts everything picked into one
// object, Ctrl+X cuts the picked section onto the clipboard and Ctrl+V puts it
// back in exactly the same place as a separate object. Finish writes a new
// object as a copy of the element it came from and drops an emptied element.
import { beforeEach, describe, expect, it } from "vitest";
import { clearEditClipboard, editorState, keyDown, pointerDown, pointerUp, type EditorState, type PointerInput } from "../src/lib/pathedit/gesture";
import { IDENTITY, toPathData } from "../src/lib/pathedit/model";
import { loadObjects, writeObjects } from "../src/lib/pathedit/objects";
import { editableSub, newSession, undoSession } from "../src/lib/pathedit/session";
import { combineSession, pickedSubs, piecesOf, splitSession } from "../src/lib/pathedit/split";
import { annotatePaths } from "../src/lib/pathedit/svgdoc";
import { addedData } from "../src/lib/pathedit/objects";
import { liveOrder } from "../src/svg/pathedit/liveorder";
import { livePaint } from "../src/svg/pathedit/livepaint";
import { EDIT_HOTKEYS } from "../src/svg/pathedit/hotkeys";

// one <path> holding three lines, drawn by its pen only, inside a moved <g>; and a second line shape
const HEAD = '<svg viewBox="0 0 100 100" fill="none" stroke="#000" stroke-width="2"><g transform="translate(10 0)">';
const LINES = `${HEAD}<path id="a" class="k" d="M0 0L20 0M0 10L20 10M0 20L20 20"/></g><path d="M0 40L20 40"/></svg>`;
const T = { ...IDENTITY, e: 10 };
const M = [T, IDENTITY];
const start = (objects: number[] = [], src = LINES, m = M): EditorState => editorState(newSession(loadObjects(src, m), objects));
const on = (x: number, y: number, more: Partial<PointerInput> = {}): PointerInput => ({ p: { x, y }, ctrl: false, alt: false, shift: false, unitsPerPx: 0.1, ...more });
const click = (st: EditorState, input: PointerInput): EditorState => pointerUp(pointerDown(st, input));
const ctrl = (st: EditorState, key: string): EditorState => keyDown(st, { key, ctrl: true, shift: false }).state;
const owners = (st: EditorState) => st.session.model.subs.map((s) => s.owner);

beforeEach(() => clearEditClipboard());

describe("Split — picked pieces become objects of their own", () => {
  it("a line picked inside a path is split off; picking another line then shows only that object", () => {
    const st = click(start(), on(20, 0));
    const s = splitSession(st.session);
    expect(s.model.subs.map((x) => x.owner)).toEqual([2, 0, 0, 1]);
    expect(s.model.subs[0]).toMatchObject({ paints: false, halfStroke: 1 });
    expect(s.undo).toHaveLength(1);
    expect(s.objects).toEqual([2]);
    const next = click(editorState(s), on(20, 10));
    expect(next.session.objects).toEqual([0]);
    expect(editableSub(next.session, 0)).toBe(false);
    expect(undoSession(s).model.subs.map((x) => x.owner)).toEqual([0, 0, 0, 1]);
  });

  it("an object picked whole falls apart into all its pieces; one with a single piece stays", () => {
    const s = splitSession(start([0]).session);
    expect(s.model.subs.map((x) => x.owner)).toEqual([0, 2, 3, 1]);
    expect([...s.objects].sort()).toEqual([0, 2, 3]);
    const single = start([1]).session;
    expect(splitSession(single)).toBe(single);
    const none = start().session;
    expect(splitSession(none)).toBe(none);
  });

  it("a fill and its hole are one piece: they stay together", () => {
    const src = '<svg><path fill-rule="evenodd" d="M0 0L30 0L30 30L0 30ZM10 10L20 10L20 20L10 20ZM50 0L60 0L60 10L50 10Z"/></svg>';
    const st = start([0], src, [IDENTITY]);
    expect(piecesOf(st.session.model, pickedSubs(st.session))).toEqual([[0, 1], [2]]);
    expect(splitSession(st.session).model.subs.map((x) => x.owner)).toEqual([0, 0, 1]);
  });

  it("Finish writes the split-off line as a copy of its element — same look, no id, its own units — right after it", () => {
    const s = splitSession(click(start(), on(20, 0)).session);
    expect(writeObjects(LINES, s, M)).toBe(`${HEAD}<path id="a" class="k" d="M0 10L20 10M0 20L20 20"/><path d="M0 0L20 0" class="k"/></g><path d="M0 40L20 40"/></svg>`);
  });

  it("a basic shape's piece is copied as a <path>, its colour set in the session kept", () => {
    const src = '<svg><rect id="r" x="0" y="0" width="10" height="10" fill="red"/><path d="M50 0L60 0L60 10L50 10Z"/></svg>';
    const base = combineSession(start([0, 1], src, [IDENTITY, IDENTITY]).session);
    const s = splitSession({ ...base, model: { ...base.model, paint: { 0: "#00FF00" } }, objects: [0], selection: [] });
    const out = writeObjects(src, s, [IDENTITY, IDENTITY]) as string;
    expect(out).toBe('<svg><rect id="r" x="0" y="0" width="10" height="10" fill="#00FF00"/><path d="M50 0L60 0L60 10L50 10Z" fill="#00FF00"/></svg>');
  });
});

describe("Combine — everything picked becomes one object", () => {
  it("two shapes become one: the first takes the other's line, drawn its way, and the emptied element is not written", () => {
    const s = combineSession(start([0, 1]).session);
    expect(s.model.subs.map((x) => x.owner)).toEqual([0, 0, 0, 0]);
    expect(s.objects).toEqual([0]);
    expect(writeObjects(LINES, s, M)).toBe(`${HEAD}<path id="a" class="k" d="M0 0L20 0M0 10L20 10M0 20L20 20M-10 40L10 40"/></g></svg>`);
    expect(undoSession(s).model.subs.map((x) => x.owner)).toEqual([0, 0, 0, 1]);
  });

  it("one object, or nothing, picked changes nothing", () => {
    const one = start([0]).session;
    expect(combineSession(one)).toBe(one);
    const none = start().session;
    expect(combineSession(none)).toBe(none);
  });

  it("split and combined back is the file again; a combined-away member leaves its group", () => {
    const split = splitSession(start([0]).session);
    const back = combineSession({ ...split, objects: [0, 2, 3], selection: [] });
    expect(back.model.subs.map((x) => x.owner)).toEqual([0, 0, 0, 1]);
    expect(writeObjects(LINES, back, M)).toBe(LINES);
    const grouped = { ...start([0, 1]).session };
    const s = combineSession({ ...grouped, model: { ...grouped.model, groups: [[0, 1]] } });
    expect(s.model.groups).toEqual([]);
  });

  it("a line picked in one shape joins another shape, the rest of its own stays", () => {
    const st = click(click(start(), on(20, 0)), on(10, 40, { shift: true }));
    const s = combineSession(st.session);
    expect(s.model.subs.map((x) => x.owner)).toEqual([0, 0, 0, 0]);
    const other = combineSession({ ...start().session, objects: [0, 1], selection: [{ sub: 0, i: 0 }, { sub: 0, i: 1 }, { sub: 3, i: 0 }, { sub: 3, i: 1 }] });
    expect(other.model.subs.map((x) => x.owner)).toEqual([0, 0, 0, 0]);
  });
});

describe("Ctrl+X and Ctrl+V — cut a section, paste it back as its own object", () => {
  it("Ctrl+X takes the picked line out (one undo step); Ctrl+V puts it back in exactly the same place as a new object", () => {
    const cut = ctrl(click(start(), on(20, 0)), "x");
    expect(owners(cut)).toEqual([0, 0, 1]);
    expect(cut.session.selection).toEqual([]);
    expect(cut.session.undo).toHaveLength(1);
    const pasted = ctrl(cut, "v");
    expect(owners(pasted)).toEqual([0, 0, 1, 2]);
    expect(toPathData({ subs: [pasted.session.model.subs[3]] })).toBe("M10 0L30 0");
    expect(pasted.session.model.subs[3]).toMatchObject({ paints: false, halfStroke: 1 });
    expect(pasted.session.selection).toEqual([{ sub: 3, i: 0 }, { sub: 3, i: 1 }]);
    expect(pasted.session.objects).toContain(2);
    expect(writeObjects(LINES, pasted.session, M)).toBe(`${HEAD}<path id="a" class="k" d="M0 10L20 10M0 20L20 20"/><path d="M0 0L20 0" class="k"/></g><path d="M0 40L20 40"/></svg>`);
  });

  it("a section cut out of a line leaves both ends where they were, and pastes back on them", () => {
    const src = '<svg fill="none" stroke="#000"><path d="M0 0L10 0L20 0L30 0"/></svg>';
    const st = start([0], src, [IDENTITY]);
    const picked = { ...st, session: { ...st.session, selection: [{ sub: 0, i: 1 }, { sub: 0, i: 2 }] } };
    const cut = ctrl(picked, "x");
    expect(toPathData(cut.session.model)).toBe("M0 0L10 0M20 0L30 0");
    const pasted = ctrl(cut, "v");
    expect(toPathData(pasted.session.model)).toBe("M0 0L10 0M20 0L30 0M10 0L20 0");
    expect(owners(pasted)).toEqual([0, 0, 1]);
  });

  it("a closed line cut between two points opens there; a cut-away whole shape's element is not written", () => {
    const src = '<svg fill="none" stroke="#000"><path d="M0 0L10 0L10 10L0 10Z"/><path d="M50 0L60 0"/></svg>';
    const st = start([0], src, [IDENTITY, IDENTITY]);
    const cut = ctrl({ ...st, session: { ...st.session, selection: [{ sub: 0, i: 0 }, { sub: 0, i: 1 }] } }, "x");
    expect(toPathData({ subs: [cut.session.model.subs[0]] })).toBe("M10 0L10 10L0 10L0 0");
    const gone = ctrl(click(start([], src, [IDENTITY, IDENTITY]), on(55, 0)), "x");
    expect(writeObjects(src, gone.session, [IDENTITY, IDENTITY])).toBe('<svg fill="none" stroke="#000"><path d="M0 0L10 0L10 10L0 10Z"/></svg>');
  });

  it("nothing picked cuts nothing; a copy pastes in place too; in another SVG it is drawn like the selected object", () => {
    const idle = start([0]);
    expect(ctrl(idle, "x").session).toBe(idle.session);
    const copied = ctrl(ctrl(click(start(), on(20, 0)), "c"), "v");
    expect(owners(copied)).toEqual([0, 0, 0, 1, 2]);
    expect(toPathData({ subs: [copied.session.model.subs[4]] })).toBe("M10 0L30 0");
    const src = '<svg><path fill="red" d="M0 0L5 0L5 5Z"/></svg>';
    const other = ctrl(start([0], src, [IDENTITY]), "v");
    expect(other.session.model.subs[1].owner).toBe(1);
    expect(other.session.model.adds).toEqual([{ owner: 1, above: 0, own: true, like: 0 }]);
    expect(other.session.model.subs[1].paints).toBeUndefined();
  });

  it("the pasted object is picked ALONE, and a click back on it picks only it — not the shape it was cut from", () => {
    const pasted = ctrl(ctrl(click(start(), on(20, 0)), "x"), "v");
    expect(pasted.session.objects).toEqual([2]);
    const away = click(pasted, on(20, 40)); // the other line shape
    expect(away.session.objects).toEqual([1]);
    const back = click(away, on(20, 0));
    expect(back.session.objects).toEqual([2]);
    expect(back.session.selection).toEqual([{ sub: 3, i: 0 }, { sub: 3, i: 1 }]);
    expect(editableSub(back.session, 0)).toBe(false);
  });

  it("a plain click on a line of one of several selected objects picks that object alone; Shift keeps them", () => {
    const both = start([0, 1]);
    expect(click(both, on(10, 40)).session.objects).toEqual([1]); // on the line, between its points
    expect(click(start([0]), on(20, 40, { shift: true })).session.objects).toEqual([0, 1]);
  });

  it("a piece cut out of a grouped shape pastes as an object in no group", () => {
    const st = click(start(), on(20, 0));
    const grouped = { ...st, session: { ...st.session, model: { ...st.session.model, groups: [[0, 1]] } } };
    const pasted = ctrl(ctrl(grouped, "x"), "v");
    expect(pasted.session.model.groups).toEqual([[0, 1]]);
    expect(pasted.session.objects).toEqual([2]);
  });

  it("the legend lists Ctrl+X", () => {
    expect(EDIT_HOTKEYS.map((h) => h.keys)).toContain("Ctrl+X");
  });
});

describe("the artboard shows a split-off object", () => {
  it("as a copy of its shape's element right after it, in that shape's units, and takes it away on undo", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = annotatePaths(LINES);
    const s = splitSession(click(start(), on(20, 0)).session);
    liveOrder(root, LINES, s.model);
    livePaint(root, s.model, (o) => addedData(s.model, o, M), true);
    const g = () => root.querySelector("g") as Element;
    expect(Array.from(g().children).map((el) => el.getAttribute("data-edit-path"))).toEqual(["0", "2"]);
    const copy = g().children[1];
    expect(copy.getAttribute("d")).toBe("M0 0L20 0");
    expect(copy.getAttribute("class")).toBe("k");
    expect(copy.hasAttribute("id")).toBe(false);
    liveOrder(root, LINES, undoSession(s).model);
    livePaint(root, undoSession(s).model, (o) => addedData(s.model, o, M), true);
    expect(g().children).toHaveLength(1);
  });
});
