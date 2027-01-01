// pathedit_layer_order.test.ts — layer order in edit mode (2026-11-27): Ctrl+]
// brings the selected shapes one step forward, Ctrl+[ sends them one step back
// (Ctrl+Shift+] / [ : to the front / to the back), as in Illustrator. A shape
// moves only among its siblings (the same group), so its transforms and
// inherited paint never change. The order is part of the session's model: Undo
// restores it, Finish writes the elements in the new order (with any geometry
// edits), and a click on an overlap picks the shape now on top.
import { describe, expect, it } from "vitest";
import { editorState, keyDown, type EditorState } from "../src/lib/pathedit/gesture";
import { IDENTITY } from "../src/lib/pathedit/model";
import { addedData, hasDirtyObjects, loadObjects, writeObjects } from "../src/lib/pathedit/objects";
import { arrangeSession, drawOrder } from "../src/lib/pathedit/layers";
import { paintedSubAt } from "../src/lib/pathedit/region";
import { newSession, undoSession } from "../src/lib/pathedit/session";
import { annotatePaths } from "../src/lib/pathedit/svgdoc";
import { liveOrder } from "../src/svg/pathedit/liveorder";
import { livePaint } from "../src/svg/pathedit/livepaint";
import { modalKeyAction } from "../src/svg/pathedit/hotkeys";

const sq = (x: number, fill: string) => `<path fill="${fill}" d="M${x} 0L${x + 20} 0L${x + 20} 20L${x} 20Z"/>`;
/** Three overlapping squares: red (0) under green (1) under blue (2). */
const SRC = `<svg viewBox="0 0 100 100">${sq(0, "red")}${sq(5, "green")}<rect x="10" y="0" width="20" height="20" fill="blue"></rect></svg>`;
const I = [IDENTITY, IDENTITY, IDENTITY, IDENTITY];
const start = (objects: number[], src = SRC): EditorState => editorState(newSession(loadObjects(src, I), objects));
const fills = (markup: string) => [...markup.matchAll(/fill="(\w+)"/g)].map((m) => m[1]);

describe("arranging the selected shapes", () => {
  it("Ctrl+] brings one step forward; Ctrl+[ sends one step back", () => {
    const fwd = arrangeSession(SRC, start([0]).session, "forward");
    expect(drawOrder(fwd.model, 3)).toEqual([1, 0, 2]);
    const back = arrangeSession(SRC, start([2]).session, "backward");
    expect(drawOrder(back.model, 3)).toEqual([0, 2, 1]);
  });

  it("to the front / to the back, and no change at the edge", () => {
    expect(drawOrder(arrangeSession(SRC, start([0]).session, "front").model, 3)).toEqual([1, 2, 0]);
    expect(drawOrder(arrangeSession(SRC, start([2]).session, "back").model, 3)).toEqual([2, 0, 1]);
    const s = start([2]).session;
    expect(arrangeSession(SRC, s, "forward")).toBe(s);
  });

  it("several selected shapes keep their own order and move together", () => {
    const four = `<svg>${sq(0, "red")}${sq(5, "green")}${sq(10, "blue")}${sq(15, "black")}</svg>`;
    const s = editorState(newSession(loadObjects(four, I), [0, 1])).session;
    expect(drawOrder(arrangeSession(four, s, "forward").model, 4)).toEqual([2, 0, 1, 3]);
    expect(drawOrder(arrangeSession(four, s, "front").model, 4)).toEqual([2, 3, 0, 1]);
  });

  it("a shape moves among its siblings, groups too — never out of its group", () => {
    const grouped = `<svg>${sq(0, "red")}<g transform="scale(2)">${sq(5, "green")}</g>${sq(10, "blue")}</svg>`;
    // red's next sibling is the group: it passes the whole of it (2027-01-01: a group is one layer), then blue
    const red = editorState(newSession(loadObjects(grouped, I), [0])).session;
    expect(drawOrder(arrangeSession(grouped, red, "forward").model, 3)).toEqual([1, 0, 2]);
    // green is all of its group: the group itself moves
    const green = editorState(newSession(loadObjects(grouped, I), [1])).session;
    expect(drawOrder(arrangeSession(grouped, green, "front").model, 3)).toEqual([0, 2, 1]);
    const out = writeObjects(grouped, arrangeSession(grouped, red, "front"), I) as string;
    expect(fills(out)).toEqual(["green", "blue", "red"]);
    expect(out).toContain('<g transform="scale(2)">');
  });
});

describe("the arranged order in the session and the file", () => {
  it("is undoable and makes the edit dirty", () => {
    const st = start([0]);
    const moved = { ...st, session: arrangeSession(SRC, st.session, "forward") };
    expect(hasDirtyObjects(moved.session)).toBe(true);
    const undone = keyDown(moved, { key: "z", ctrl: true, shift: false }).state;
    expect(drawOrder(undone.session.model, 3)).toEqual([0, 1, 2]);
    expect(hasDirtyObjects(undone.session)).toBe(false);
  });

  it("Finish writes the elements in the new order, each with its own attributes", () => {
    const st = start([2]);
    const out = writeObjects(SRC, arrangeSession(SRC, st.session, "back"), I);
    expect(out).not.toBeNull();
    expect(fills(out as string)).toEqual(["blue", "red", "green"]);
    expect(out).toContain('<rect x="10" y="0" width="20" height="20" fill="blue"></rect>');
  });

  it("a click on the overlap picks the shape now on top", () => {
    const st = start([0]);
    const front = arrangeSession(SRC, st.session, "front").model;
    const sub = paintedSubAt(front, { x: 15, y: 10 });
    expect(sub === null ? null : front.subs[sub].owner).toBe(0);
  });
});

describe("the keys", () => {
  const key = (k: string, code: string, shift = false) => modalKeyAction({ key: k, code, ctrlKey: true, metaKey: false, shiftKey: shift, altKey: false });
  it("Ctrl+] / Ctrl+[ and with Shift, also on keyboards where the bracket key types another letter", () => {
    expect(key("]", "BracketRight")).toBe("layer-forward");
    expect(key("[", "BracketLeft")).toBe("layer-backward");
    expect(key("}", "BracketRight", true)).toBe("layer-front");
    expect(key("{", "BracketLeft", true)).toBe("layer-back");
    expect(key("ú", "BracketLeft")).toBe("layer-backward");
    expect(key(")", "BracketRight")).toBe("layer-forward");
  });
});

describe("every object is in the stack (2026-11-29): lines inside a shape, split-off and pasted objects", () => {
  // one <path> holding two lines (object 0), then a line shape of its own (object 1)
  const LINES = '<svg viewBox="0 0 50 50" fill="none" stroke="#000"><path d="M0 0L20 0M0 10L20 10"/><path d="M0 40L20 40"/></svg>';
  const J = [IDENTITY, IDENTITY];
  const lines = (objects: number[], selection: { sub: number; i: number }[] = []) => ({ ...newSession(loadObjects(LINES, J), objects), selection });
  const firstLine = [{ sub: 0, i: 0 }, { sub: 0, i: 1 }];
  const ds = (markup: string) => [...markup.matchAll(/ d="([^"]*)"/g)].map((m) => m[1]);

  it("a line picked inside a shape is split off and moves alone: forward over the next shape", () => {
    const s = arrangeSession(LINES, lines([0], firstLine), "forward");
    expect(s.model.subs.map((x) => x.owner)).toEqual([2, 0, 1]);
    expect(s.objects).toEqual([2]);
    expect(s.undo).toHaveLength(1);
    expect(ds(writeObjects(LINES, s, J) as string)).toEqual(["M0 10L20 10", "M0 40L20 40", "M0 0L20 0"]);
  });

  it("backward it goes under the rest of its own shape; again there is nothing left to pass", () => {
    const s = arrangeSession(LINES, lines([0], firstLine), "backward");
    expect(ds(writeObjects(LINES, s, J) as string)).toEqual(["M0 0L20 0", "M0 10L20 10", "M0 40L20 40"]);
    expect(arrangeSession(LINES, s, "backward")).toBe(s);
    expect(ds(writeObjects(LINES, arrangeSession(LINES, s, "front"), J) as string)).toEqual(["M0 10L20 10", "M0 40L20 40", "M0 0L20 0"]);
  });

  it("a file shape passes a split-off object, and to the back goes under it", () => {
    const split = arrangeSession(LINES, lines([0], firstLine), "forward"); // 0, 1, then the split-off line on top
    const down = arrangeSession(LINES, { ...split, objects: [2], selection: [] }, "backward");
    expect(ds(writeObjects(LINES, down, J) as string)).toEqual(["M0 10L20 10", "M0 0L20 0", "M0 40L20 40"]);
    const up = arrangeSession(LINES, { ...down, objects: [0], selection: [] }, "front");
    expect(ds(writeObjects(LINES, up, J) as string)).toEqual(["M0 0L20 0", "M0 40L20 40", "M0 10L20 10"]);
    expect(undoSession(up).model.adds).toEqual(down.model.adds);
  });

  it("a picked line with nothing to pass changes nothing — the shape is not split for it", () => {
    const one = '<svg fill="none" stroke="#000"><path d="M0 0L20 0M0 10L20 10"/></svg>';
    const s = { ...newSession(loadObjects(one, J), [0]), selection: firstLine };
    expect(arrangeSession(one, s, "forward")).toBe(s);
  });

  it("the artboard shows the arranged objects in the order Finish writes", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = annotatePaths(LINES);
    const shown = () => Array.from(root.querySelectorAll("svg > *")).map((el) => el.getAttribute("d"));
    const up = arrangeSession(LINES, lines([0], firstLine), "forward");
    liveOrder(root, LINES, up.model);
    livePaint(root, up.model, (o) => addedData(up.model, o, J), true);
    expect(shown().slice(1)).toEqual(["M0 40L20 40", "M0 0L20 0"]);
    const down = arrangeSession(LINES, { ...up, selection: [] }, "back");
    liveOrder(root, LINES, down.model);
    livePaint(root, down.model, (o) => addedData(down.model, o, J), true);
    expect(shown()[0]).toBe("M0 0L20 0");
  });
});
