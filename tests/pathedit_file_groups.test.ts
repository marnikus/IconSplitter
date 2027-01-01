// pathedit_file_groups.test.ts — the file's own groups (`<g>`) in edit mode
// (2027-01-01, user: "can not ungroup if it in groups", "groups also should be
// moved up / down as layers on shortcuts", "make dragging layers in the layer
// panel possible, also changing layers between groups"). Ctrl+Shift+G takes a
// file group apart one level at a time; Ctrl+] / Ctrl+[ move a whole group past
// its neighbour, shape or group; a layer or a group is dropped anywhere, in
// another group too. Nothing that moves changes its look: what it inherited
// from the group it leaves goes with it.
import { describe, expect, it } from "vitest";
import { groupSession } from "../src/lib/pathedit/groups";
import { arrangeSession, type Arrange } from "../src/lib/pathedit/layers";
import { canDrop, draggedRows, dropSession, type Drop } from "../src/lib/pathedit/layermove";
import { layerTree, type LayerNode } from "../src/lib/pathedit/layertree";
import { IDENTITY, type Affine } from "../src/lib/pathedit/model";
import { addedData, hasDirtyObjects, loadObjects, loadWritten, writeObjects, writtenOwners } from "../src/lib/pathedit/objects";
import { newSession, redoSession, undoSession, type EditSession } from "../src/lib/pathedit/session";
import { splitSession } from "../src/lib/pathedit/split";
import { annotatePaths } from "../src/lib/pathedit/svgdoc";
import { ungroupSession, whyNotUngrouped } from "../src/lib/pathedit/ungroup";
import { liveOrder } from "../src/svg/pathedit/liveorder";
import { livePaint } from "../src/svg/pathedit/livepaint";

const p = (x: number, more = "") => `<path d="M${x} 0L${x + 9} 0L${x + 9} 9Z"${more}/>`;
/** The burger: three groups, bottom to top — bun (0), cheese (1), seeds (2, 3). */
const BURGER = `<svg viewBox="0 0 90 90"><g id="bun" fill="#FFB020">${p(0)}</g><g id="cheese" fill="#FFE9B0">${p(10)}</g><g id="seeds" fill="#FFF3D0">${p(20)}${p(30, ' fill="#FFFFFF"')}</g></svg>`;
const matrices = (n = 9): Affine[] => Array.from({ length: n }, () => IDENTITY);
const open = (src: string, objects: number[], m: Affine[] = matrices()): EditSession => newSession(loadObjects(src, m), objects);
const written = (src: string, s: EditSession, m: Affine[] = matrices()) => writeObjects(src, s, m) ?? src;
type Shown = string | [string, Shown[]];
const shown = (nodes: LayerNode[]): Shown[] => nodes.map((n) => (n.kind === "object" ? `${n.label}#${n.owner}` : [n.label, shown(n.children)]));
const list = (src: string, s: EditSession) => shown(layerTree(src, s.model));

describe("Ctrl+Shift+G on the file's own groups", () => {
  it("takes every selected group apart; each shape keeps the colour the group gave it", () => {
    const s = ungroupSession(open(BURGER, [0, 1, 2, 3]), BURGER);
    expect(list(BURGER, s)).toEqual(["<Path>#3", "<Path>#2", "cheese#1", "bun#0"]);
    expect(written(BURGER, s)).toBe(`<svg viewBox="0 0 90 90">${p(0, ' id="bun" fill="#FFB020"')}${p(10, ' id="cheese" fill="#FFE9B0"')}${p(20, ' fill="#FFF3D0"')}${p(30, ' fill="#FFFFFF"')}</svg>`);
    expect(s.objects).toEqual([0, 1, 2, 3]);
  });

  it("is one undo step, and a change that is saved", () => {
    const s = ungroupSession(open(BURGER, [2, 3]), BURGER);
    expect(hasDirtyObjects(s)).toBe(true);
    expect(s.undo).toHaveLength(1);
    expect(hasDirtyObjects(undoSession(s))).toBe(false);
    expect(list(BURGER, undoSession(s))).toEqual(list(BURGER, open(BURGER, [])));
    expect(list(BURGER, redoSession(undoSession(s)))).toEqual(list(BURGER, s));
  });

  it("only the selected groups: the others stay as they are in the file", () => {
    const out = written(BURGER, ungroupSession(open(BURGER, [2, 3]), BURGER));
    expect(out).toContain(`<g id="bun" fill="#FFB020">${p(0)}</g><g id="cheese" fill="#FFE9B0">${p(10)}</g>${p(20, ' fill="#FFF3D0"')}`);
  });

  it("one shape of a group picked: the group it is in is taken apart", () => {
    const s = ungroupSession(open(BURGER, [2]), BURGER);
    expect(list(BURGER, s)).toEqual(["<Path>#3", "<Path>#2", ["cheese", ["<Path>#1"]], ["bun", ["<Path>#0"]]]);
  });

  it("groups in groups: one level at a time, the outer one first", () => {
    const nested = `<svg><g id="all" transform="translate(5 0)" stroke="#111111"><g id="in" transform="scale(2)">${p(0)}${p(10)}</g>${p(20, ' transform="rotate(4)"')}</g></svg>`;
    const one = ungroupSession(open(nested, [0, 1, 2]), nested);
    expect(list(nested, one)).toEqual(["<Path>#2", ["in", ["<Path>#1", "<Path>#0"]]]);
    expect(written(nested, one)).toBe(`<svg><g id="in" transform="translate(5 0) scale(2)" stroke="#111111">${p(0)}${p(10)}</g>${p(20, ' transform="translate(5 0) rotate(4)" stroke="#111111"')}</svg>`);
    const two = ungroupSession(one, nested);
    expect(list(nested, two)).toEqual(["<Path>#2", "<Path>#1", "<Path>#0"]);
    expect(written(nested, two)).toContain(p(0, ' transform="translate(5 0) scale(2)" stroke="#111111"'));
  });

  it("a group made with Ctrl+G over several file groups goes first, and theirs stay", () => {
    const g = groupSession(open(BURGER, [0, 1]));
    const s = ungroupSession(g, BURGER);
    expect(s.model.groups).toEqual([]);
    expect(list(BURGER, s)).toEqual(list(BURGER, open(BURGER, [])));
    expect(list(BURGER, ungroupSession(s, BURGER))).toEqual([["seeds", ["<Path>#3", "<Path>#2"]], "cheese#1", "bun#0"]);
  });

  it("a Ctrl+G group inside a file group: the file group goes first, when it is selected whole", () => {
    const g = groupSession(open(BURGER, [2, 3]));
    const s = ungroupSession(g, BURGER);
    expect(list(BURGER, s)[0]).toEqual(["Group 1", ["<Path>#3", "<Path>#2"]]);
    expect(list(BURGER, ungroupSession(s, BURGER)).slice(0, 2)).toEqual(["<Path>#3", "<Path>#2"]);
  });

  it("a shape in no group: nothing happens", () => {
    const flat = `<svg>${p(0)}${p(10)}</svg>`;
    const s = open(flat, [0, 1]);
    expect(ungroupSession(s, flat)).toBe(s);
    expect(whyNotUngrouped(s, flat)).toBe(null);
  });

  it("a group with an effect on the whole of it (a clip, mask, filter or class) stays, and it is said", () => {
    const clip = `<svg><defs><clipPath id="c"><rect width="5" height="5"/></clipPath></defs><g id="cut" clip-path="url(#c)">${p(0)}${p(10)}</g></svg>`;
    const s = open(clip, [0, 1]);
    expect(ungroupSession(s, clip)).toBe(s);
    expect(whyNotUngrouped(s, clip)).toContain("cut");
  });

  it("the group's opacity goes to its shapes; what the app does not list stays where it is", () => {
    const src = `<svg>\n  <title>t</title>\n  <g opacity="0.5">\n    ${p(0)}\n    <text>hi</text>\n    ${p(10, ' opacity="0.5"')}\n  </g>\n  ${p(20)}\n</svg>`;
    const out = written(src, ungroupSession(open(src, [0, 1]), src));
    expect(out).toContain(p(0, ' opacity="0.5"'));
    expect(out).toContain(p(10, ' opacity="0.25"'));
    expect(out).toMatch(/<g opacity="0.5">\s*<text>hi<\/text>\s*<\/g>/);
    expect(out).toContain("<title>t</title>");
    expect(out.indexOf(p(20))).toBeGreaterThan(out.indexOf("</g>"));
  });
});

describe("Ctrl+] / Ctrl+[ on groups", () => {
  const moved = (src: string, objects: number[], how: Arrange) => arrangeSession(src, open(src, objects), how);

  it("a whole group passes its neighbour group, one step per press", () => {
    const up = moved(BURGER, [0], "forward");
    expect(list(BURGER, up).map((n) => n[0])).toEqual(["seeds", "bun", "cheese"]);
    const top = arrangeSession(BURGER, up, "forward");
    expect(list(BURGER, top).map((n) => n[0])).toEqual(["bun", "seeds", "cheese"]);
    expect(arrangeSession(BURGER, top, "forward")).toBe(top);
    expect(list(BURGER, moved(BURGER, [2, 3], "backward")).map((n) => n[0])).toEqual(["cheese", "seeds", "bun"]);
    expect(list(BURGER, moved(BURGER, [2, 3], "back")).map((n) => n[0])).toEqual(["cheese", "bun", "seeds"]);
  });

  it("the file gets the group's whole element in the new place, unchanged", () => {
    const out = written(BURGER, moved(BURGER, [0], "front"));
    expect(out).toBe(`<svg viewBox="0 0 90 90"><g id="cheese" fill="#FFE9B0">${p(10)}</g><g id="seeds" fill="#FFF3D0">${p(20)}${p(30, ' fill="#FFFFFF"')}</g><g id="bun" fill="#FFB020">${p(0)}</g></svg>`);
  });

  it("several groups go together", () => {
    expect(list(BURGER, moved(BURGER, [0, 1], "forward")).map((n) => n[0])).toEqual(["cheese", "bun", "seeds"]);
  });

  it("a part of a group moves inside it only", () => {
    const s = moved(BURGER, [2], "forward");
    expect(list(BURGER, s)[0]).toEqual(["seeds", ["<Path>#2", "<Path>#3"]]);
    expect(arrangeSession(BURGER, s, "forward")).toBe(s);
  });

  it("a shape beside groups passes a whole group, and a Ctrl+G group is one layer too", () => {
    const src = `<svg>${p(0)}<g id="a">${p(10)}${p(20)}</g>${p(30)}${p(40)}${p(50)}</svg>`;
    expect(list(src, moved(src, [0], "forward"))).toEqual(["<Path>#5", "<Path>#4", "<Path>#3", "<Path>#0", ["a", ["<Path>#2", "<Path>#1"]]]);
    const grouped = { ...groupSession(open(src, [3, 4])), objects: [5] };
    expect(list(src, arrangeSession(src, grouped, "backward"))).toEqual([["Group 1", ["<Path>#4", "<Path>#3"]], "<Path>#5", ["a", ["<Path>#2", "<Path>#1"]], "<Path>#0"]);
  });
});

describe("dragging layers", () => {
  const drop = (src: string, s: EditSession, rows: string[], to: Drop) => dropSession(src, s, rows, to);

  it("a shape goes into another group, above the one it is dropped on, and keeps its look", () => {
    const s = drop(BURGER, open(BURGER, []), ["o0"], { at: "above", key: "o2" });
    expect(list(BURGER, s)).toEqual([["seeds", ["<Path>#3", "bun#0", "<Path>#2"]], ["cheese", ["<Path>#1"]]]);
    // the emptied group "bun" is gone; its only shape keeps its name and colour
    expect(written(BURGER, s)).toBe(`<svg viewBox="0 0 90 90"><g id="cheese" fill="#FFE9B0">${p(10)}</g><g id="seeds" fill="#FFF3D0">${p(20)}${p(0, ' id="bun" fill="#FFB020"')}${p(30, ' fill="#FFFFFF"')}</g></svg>`);
    expect(s.objects).toEqual([0]);
    expect(s.undo).toHaveLength(1);
    expect(list(BURGER, undoSession(s))).toEqual(list(BURGER, open(BURGER, [])));
  });

  it("a shape dropped on a group's row goes on top in it; below the lowest shape it goes under it", () => {
    expect(list(BURGER, drop(BURGER, open(BURGER, []), ["o1"], { at: "inside", key: "g2" }))[0]).toEqual(["seeds", ["cheese#1", "<Path>#3", "<Path>#2"]]);
    expect(list(BURGER, drop(BURGER, open(BURGER, []), ["o1"], { at: "below", key: "o2" }))[0]).toEqual(["seeds", ["<Path>#3", "<Path>#2", "cheese#1"]]);
  });

  it("a shape goes out of its group, between groups", () => {
    const s = drop(BURGER, open(BURGER, []), ["o3"], { at: "below", key: "g1" });
    expect(list(BURGER, s)).toEqual([["seeds", ["<Path>#2"]], ["cheese", ["<Path>#1"]], "<Path>#3", ["bun", ["<Path>#0"]]]);
  });

  it("a whole group is dropped beside or into another one", () => {
    const beside = drop(BURGER, open(BURGER, []), ["g2"], { at: "below", key: "g0" });
    expect(list(BURGER, beside).map((n) => n[0])).toEqual(["cheese", "bun", "seeds"]);
    const into = drop(BURGER, open(BURGER, []), ["g2"], { at: "inside", key: "g0" });
    expect(list(BURGER, into)).toEqual([["cheese", ["<Path>#1"]], ["bun", [["seeds", ["<Path>#3", "<Path>#2"]], "<Path>#0"]]]);
    expect(written(BURGER, into)).toContain(`<g id="bun" fill="#FFB020">${p(0)}<g id="seeds" fill="#FFF3D0">`);
  });

  it("layers from several groups land together, in the order they are drawn in", () => {
    const s = drop(BURGER, open(BURGER, [3, 0]), ["o3", "g0"], { at: "above", key: "g1" });
    expect(list(BURGER, s)).toEqual([["seeds", ["<Path>#2"]], "<Path>#3", ["bun", ["<Path>#0"]], ["cheese", ["<Path>#1"]]]);
  });

  it("never into itself, and a drop where it already is changes nothing", () => {
    const s = open(BURGER, []);
    expect(canDrop(BURGER, s, ["g2"], { at: "above", key: "o2" })).toBe(false);
    expect(drop(BURGER, s, ["g2"], { at: "inside", key: "g2" })).toBe(s);
    expect(drop(BURGER, s, ["o3"], { at: "above", key: "o2" }).model).toBe(s.model);
  });

  it("moved groups: a shape dropped between them keeps its place on the page and its line width", () => {
    const src = `<svg fill="none"><g id="a" transform="translate(10 0)" stroke="#AA0000" stroke-width="2">${p(0)}${p(10)}</g><g id="b" transform="scale(2)" stroke="#00AA00">${p(20)}</g></svg>`;
    const out = written(src, drop(src, open(src, []), ["o1"], { at: "above", key: "o2" }));
    expect(out).toContain(`<g id="b" transform="scale(2)" stroke="#00AA00">${p(20)}${p(10, ' transform="matrix(0.5 0 0 0.5 5 0)" stroke="#AA0000" stroke-width="2"')}</g>`);
    const back = written(src, drop(src, open(src, []), ["o2"], { at: "inside", key: "g0" })); // b's shape states no width of its own: 1, not a's 2
    expect(back).toContain('transform="matrix(2 0 0 2 -10 0)" stroke="#00AA00" stroke-width="1"');
  });

  it("into a Ctrl+G group it joins it; out of it, it leaves it", () => {
    const src = `<svg>${p(0)}${p(10)}${p(20)}${p(30)}</svg>`;
    const g = groupSession(open(src, [0, 1]));
    const joined = drop(src, g, ["o3"], { at: "inside", key: "eg1" });
    expect(list(src, joined)).toEqual(["<Path>#2", ["Group 1", ["<Path>#3", "<Path>#1", "<Path>#0"]]]);
    const left = drop(src, joined, ["o0"], { at: "above", key: "o2" });
    expect(list(src, left)).toEqual(["<Path>#0", "<Path>#2", ["Group 1", ["<Path>#3", "<Path>#1"]]]);
    const whole = drop(src, joined, ["eg1"], { at: "above", key: "o2" });
    expect(list(src, whole)).toEqual([["Group 1", ["<Path>#3", "<Path>#1", "<Path>#0"]], "<Path>#2"]);
  });

  it("an object the session made (split off) is dropped into a group like any other", () => {
    const src = `<svg><path fill="none" stroke="#123456" d="M0 0L5 0M0 9L5 9"/><g id="g" transform="scale(2)" stroke="#FFFFFF">${p(20)}</g></svg>`;
    const cut = splitSession({ ...open(src, [0]), selection: [{ sub: 0, i: 0 }, { sub: 0, i: 1 }] });
    const s = drop(src, cut, ["o2"], { at: "inside", key: "g0" });
    expect(list(src, s)).toEqual([["g", ["<Path>#2", "<Path>#1"]], "<Path>#0"]);
    expect(written(src, s)).toBe(`<svg><path fill="none" stroke="#123456" d="M0 9L5 9"/><g id="g" transform="scale(2)" stroke="#FFFFFF">${p(20)}<path d="M0 0L5 0" fill="none" stroke="#123456" transform="matrix(0.5 0 0 0.5 0 0)"/></g></svg>`);
  });

  it("grabbing a selected group's row takes all that is selected; a layer inside it, that layer alone", () => {
    const s = open(BURGER, [0, 2, 3]);
    expect(draggedRows(BURGER, s, "g2")).toEqual(["g2", "g0"]);
    expect(draggedRows(BURGER, s, "o3")).toEqual(["o3"]);
    expect(draggedRows(BURGER, s, "o1")).toEqual(["o1"]);
    expect(draggedRows(BURGER, open(BURGER, [1, 3]), "o3")).toEqual(["o3", "g1"]);
  });
});

describe("sections of the file in a Ctrl+G group (user: “sections like dial should behave as groups”)", () => {
  // a clock: the section "dial" holds a face (0), the section "marks" (1, 2) and a cap (3); "hinges" holds 4
  const CLOCK = `<svg viewBox="0 0 90 90"><g id="dial" fill="#FFF3D0">${p(0)}<g id="marks" fill="#1060C0">${p(10)}${p(20)}</g>${p(30)}</g><g id="hinges" fill="#C0E0FF">${p(40)}</g>${p(50)}</svg>`;
  const DIAL: Shown = ["dial", ["<Path>#3", ["marks", ["<Path>#2", "<Path>#1"]], "<Path>#0"]];
  const grouped = () => groupSession(open(CLOCK, [0, 1, 2, 3, 4]));

  it("is listed as one group with the sections in it, not as a badge on every shape", () => {
    expect(list(CLOCK, grouped())).toEqual(["<Path>#5", ["Group 1", [["hinges", ["<Path>#4"]], DIAL]]]);
  });

  it("a section is taken apart by itself, also when a Ctrl+G group holds it; its shapes stay in that group", () => {
    const s = ungroupSession({ ...grouped(), objects: [0, 1, 2, 3] }, CLOCK);
    expect(list(CLOCK, s)).toEqual(["<Path>#5", ["Group 1", [["hinges", ["<Path>#4"]], "<Path>#3", ["marks", ["<Path>#2", "<Path>#1"]], "<Path>#0"]]]);
    const inner = ungroupSession({ ...grouped(), objects: [1, 2] }, CLOCK);
    expect(list(CLOCK, inner)[1]).toEqual(["Group 1", [["hinges", ["<Path>#4"]], ["dial", ["<Path>#3", "<Path>#2", "<Path>#1", "<Path>#0"]]]]);
  });

  it("everything selected: press by press the whole falls apart, the outer level first", () => {
    const one = ungroupSession(grouped(), CLOCK);
    expect(list(CLOCK, one)).toEqual(["<Path>#5", ["hinges", ["<Path>#4"]], DIAL]);
    const two = ungroupSession(one, CLOCK);
    expect(list(CLOCK, two)).toEqual(["<Path>#5", "hinges#4", "<Path>#3", ["marks", ["<Path>#2", "<Path>#1"]], "<Path>#0"]);
    const three = ungroupSession(two, CLOCK);
    expect(list(CLOCK, three)).toEqual(["<Path>#5", "hinges#4", "<Path>#3", "<Path>#2", "<Path>#1", "<Path>#0"]);
    expect(ungroupSession(three, CLOCK)).toBe(three);
  });

  it("the shortcuts move it as one layer, and a section inside it among the others in it", () => {
    expect(list(CLOCK, arrangeSession(CLOCK, grouped(), "forward")).map((n) => (typeof n === "string" ? n : n[0]))).toEqual(["Group 1", "<Path>#5"]);
    const s = arrangeSession(CLOCK, { ...grouped(), objects: [0, 1, 2, 3] }, "forward");
    expect(list(CLOCK, s)).toEqual(["<Path>#5", ["Group 1", [DIAL, ["hinges", ["<Path>#4"]]]]]);
    expect(arrangeSession(CLOCK, s, "forward")).toMatchObject({ model: s.model }); // on top in its group: it does not leave it
    const mark = arrangeSession(CLOCK, { ...grouped(), objects: [1] }, "forward");
    expect(JSON.stringify(list(CLOCK, mark))).toContain(JSON.stringify(["marks", ["<Path>#1", "<Path>#2"]]));
  });

  it("dragging: a section goes into it and out of it, and a shape dropped in one of its sections joins it", () => {
    const pair = groupSession(open(CLOCK, [4, 5]));
    const s = dropSession(CLOCK, pair, ["g0"], { at: "inside", key: "eg1" });
    expect(list(CLOCK, s)).toEqual([["Group 1", [DIAL, "<Path>#5", ["hinges", ["<Path>#4"]]]]]);
    const out = dropSession(CLOCK, grouped(), ["g2"], { at: "above", key: "o5" });
    expect(list(CLOCK, out).slice(0, 2)).toEqual([["hinges", ["<Path>#4"]], "<Path>#5"]);
    const into = dropSession(CLOCK, grouped(), ["o5"], { at: "inside", key: "g1" });
    expect(list(CLOCK, into)).toEqual([["Group 1", [["hinges", ["<Path>#4"]], ["dial", ["<Path>#3", ["marks", ["<Path>#5", "<Path>#2", "<Path>#1"]], "<Path>#0"]]]]]);
    const whole = dropSession(CLOCK, grouped(), ["eg1"], { at: "above", key: "o5" });
    expect(list(CLOCK, whole).map((n) => (typeof n === "string" ? n : n[0]))).toEqual(["Group 1", "<Path>#5"]);
    expect(canDrop(CLOCK, grouped(), ["eg1"], { at: "inside", key: "g0" })).toBe(false);
  });
});

describe("a shape the file draws a second time with <use> (pair_d3c0ca4c: the copies came out scaled twice)", () => {
  const COPIED = `<svg viewBox="0 0 90 90"><g id="jar" transform="scale(2)">${p(0)}<path id="grip" d="M10 0L19 0L19 9Z"/><use href="#grip" x="9"/></g><g id="lid" fill="#1060C0">${p(40)}</g></svg>`;

  it("its group stays a group, and it is said why; the other groups open", () => {
    const s = open(COPIED, [0, 1]);
    expect(ungroupSession(s, COPIED)).toBe(s);
    expect(whyNotUngrouped(s, COPIED)).toBe("“jar” stays a group — the file draws a part of it a second time (<use>)");
    const lid = ungroupSession(open(COPIED, [2]), COPIED);
    expect(list(COPIED, lid)[0]).toBe("lid#2");
    expect(whyNotUngrouped(open(COPIED, [2]), COPIED)).toBeNull();
  });

  it("it does not leave its group by dragging either; its neighbours do, and it moves inside the group", () => {
    const s = open(COPIED, []);
    expect(canDrop(COPIED, s, ["o1"], { at: "inside", key: "g1" })).toBe(false);
    expect(canDrop(COPIED, s, ["o0"], { at: "inside", key: "g1" })).toBe(true);
    expect(canDrop(COPIED, s, ["o1"], { at: "below", key: "o0" })).toBe(true);
    expect(canDrop(COPIED, s, ["g0"], { at: "above", key: "g1" })).toBe(true);
  });
});

describe("the written text read back (the tail cutter works on it)", () => {
  it("every shape is the object it was, after a move and with an object the session made", () => {
    const src = `<svg fill="none" stroke="#000"><path d="M0 0L5 0M0 9L5 9"/><g id="g">${p(20)}${p(30)}</g></svg>`;
    const cut = splitSession({ ...open(src, [0]), selection: [{ sub: 0, i: 0 }, { sub: 0, i: 1 }] });
    const s = arrangeSession(src, { ...cut, objects: [1, 2], selection: [] }, "back");
    expect(writtenOwners(src, s.model)).toEqual([1, 2, 0, 3]);
    const at = { source: src, model: s.model, matrices: matrices() };
    const back = loadWritten(written(src, s), at);
    const first = (m: { subs: { owner?: number; anchors: { x: number; y: number }[] }[] }) => m.subs.map((x) => `${x.owner}: ${x.anchors[0].x} ${x.anchors[0].y}`).sort();
    expect(first(back)).toEqual(first(s.model));
  });
});

describe("the artboard shows what the file will hold", () => {
  const board = (src: string) => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = annotatePaths(src);
    return root;
  };
  const paint = (root: ShadowRoot, src: string, s: EditSession) => { liveOrder(root, src, s.model); livePaint(root, s.model, (o) => addedData(s.model, o, matrices()), true); };
  const shape = (el: Element): unknown => (el.tagName === "g" ? [el.getAttribute("fill"), Array.from(el.children).map(shape)] : `${el.getAttribute("data-edit-path")}:${el.getAttribute("fill") ?? ""}`);
  const drawn = (root: ShadowRoot) => Array.from(root.querySelector("svg")?.children ?? []).map(shape);

  it("moved, dropped and ungrouped layers are drawn so at once, and undo puts them back", () => {
    const root = board(BURGER);
    const first = drawn(root);
    const s = open(BURGER, [0]);
    const up = arrangeSession(BURGER, s, "front");
    paint(root, BURGER, up);
    expect(drawn(root)).toEqual([["#FFE9B0", ["1:"]], ["#FFF3D0", ["2:", "3:#FFFFFF"]], ["#FFB020", ["0:"]]]);
    const flat = ungroupSession({ ...up, objects: [2, 3] }, BURGER);
    paint(root, BURGER, flat);
    expect(drawn(root)).toEqual([["#FFE9B0", ["1:"]], "2:#FFF3D0", "3:#FFFFFF", ["#FFB020", ["0:"]]]);
    paint(root, BURGER, undoSession(undoSession(flat)));
    expect(drawn(root)).toEqual(first);
  });
});
