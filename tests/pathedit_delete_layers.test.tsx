// pathedit_delete_layers.test.tsx — whole layers are deleted in edit mode (2027-01-01, user: "can't delete a whole layer by
// selecting the layer and deleting it. Also make it possible to delete in the layer window"). A layer picked in the list, or
// a shape clicked on the artboard, is selected without its points, and Delete knew only points: it did nothing. Now Delete
// takes what is selected whole, 🗑 in the panel's head does the same with every marked row, each in one undo step; with
// points picked Delete still means those points, and a held key never runs on from a point to the whole shape.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { editorState, keyDown, type EditorState } from "../src/lib/pathedit/gesture";
import { toggleIsolate } from "../src/lib/pathedit/isolate";
import { layerRows, layerTree, selectOwners } from "../src/lib/pathedit/layertree";
import { IDENTITY, toPathData } from "../src/lib/pathedit/model";
import { loadObjects, writeObjects } from "../src/lib/pathedit/objects";
import { removeObjects } from "../src/lib/pathedit/remove";
import { newSession, type EditSession } from "../src/lib/pathedit/session";
import { EDIT_SETTINGS_KEY, forgetEditSettings } from "../src/svg/editsettings";
import SvgPathEditor from "../src/svg/pathedit/SvgPathEditor";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// 0: "back"; <g id="dial"> with 1 and 2; 3: a rect on top
const SRC = '<svg viewBox="0 0 100 100"><path id="back" fill="red" d="M0 0L20 0L20 20Z"/>'
  + '<g id="dial" fill="#00F"><path d="M30 0L50 0L50 20Z"/><path d="M60 0L80 0L80 20Z"/></g>'
  + '<rect x="50" y="50" width="10" height="10"/></svg>';
const I = [IDENTITY, IDENTITY, IDENTITY, IDENTITY];
const session = (objects: number[], over: Partial<EditSession> = {}): EditSession => ({ ...newSession(loadObjects(SRC, I), objects), ...over });
const press = (s: EditSession, key = "Delete", how: { ctrl?: boolean; repeat?: boolean } = {}): EditorState => keyDown(editorState(s), { key, ctrl: false, shift: false, ...how }).state;
const left = (s: EditSession) => [...new Set(s.model.subs.map((x) => x.owner))];
const keys = (s: EditSession) => layerRows(layerTree(SRC, s.model)).map((r) => r.node.key);
const written = (s: EditSession) => writeObjects(SRC, s, I);

describe("Delete with layers selected", () => {
  it("takes them out whole, in one undo step", () => {
    for (const key of ["Delete", "Backspace"]) {
      const s = press(session([0, 3]), key).session;
      expect(left(s)).toEqual([1, 2]);
      expect(keys(s)).toEqual(["g0", "o2", "o1"]);
      expect([s.objects, s.selection, s.undo.length]).toEqual([[], [], 1]);
      const back = press(s, "z", { ctrl: true }).session;
      expect(toPathData(back.model)).toBe(toPathData(session([]).model));
      expect(written(back)).toBeNull(); // nothing to write: the file as it was
    }
  });

  it("is written without them, and a group of the file left with nothing in it goes too", () => {
    expect(written(press(session([0])).session)).toBe(SRC.replace('<path id="back" fill="red" d="M0 0L20 0L20 20Z"/>', ""));
    expect(written(press(session([1, 2])).session)).toBe('<svg viewBox="0 0 100 100"><path id="back" fill="red" d="M0 0L20 0L20 20Z"/><rect x="50" y="50" width="10" height="10"/></svg>');
    const was = SRC.replace("<rect", '<g id="empty"></g><rect'); // one that was empty before stays as it is
    const s = newSession(loadObjects(was, I), [0]);
    expect(writeObjects(was, press(s).session, I)).toContain('<g id="empty"></g>');
  });

  it("with points picked it means those points: the shape and the other selected shapes stay", () => {
    const s = press(session([0, 3], { selection: [{ sub: 0, i: 0 }] })).session;
    expect(left(s)).toEqual([0, 1, 2, 3]);
    expect(s.model.subs[0].anchors).toHaveLength(2);
  });

  it("a held key deletes no whole shape: it would run on from a point to the shape it was in", () => {
    const s = press(session([0, 3], { selection: [{ sub: 0, i: 0 }] })).session;
    expect(press(s, "Delete", { repeat: true }).session.model).toBe(s.model);
    expect(left(press(s).session)).toEqual([1, 2]); // pressed again on purpose
  });

  it("nothing selected, or a layer isolate mode locked: nothing happens", () => {
    const none = session([]);
    expect(press(none).session).toBe(none);
    const isolated = toggleIsolate(session([0]));
    expect(removeObjects(isolated, [3])).toBe(isolated);
    expect(left(removeObjects(isolated, [0, 3]))).toEqual([1, 2, 3]);
  });

  it("a Ctrl+G group forgets its deleted members; with one left it is no group", () => {
    const m = { ...loadObjects(SRC, I), groups: [[0, 1, 3]] };
    expect(removeObjects(newSession(m), [3]).model.groups).toEqual([[0, 1]]);
    expect(removeObjects(newSession(m), [1, 3]).model.groups).toEqual([]);
  });

  it("a shape picked with all its points on the artboard and a layer added in the list go together", () => {
    const all = [0, 1, 2].map((i) => ({ sub: 0, i }));
    const s = selectOwners(session([0], { selection: all }), [3], true);
    expect(s.objects).toEqual([0, 3]);
    expect(left(press(s).session)).toEqual([1, 2]);
  });
});

describe("in the editor", () => {
  let host: HTMLDivElement, ui: Root;
  const onFinish = vi.fn();
  beforeEach(async () => {
    localStorage.removeItem(EDIT_SETTINGS_KEY); forgetEditSettings(); onFinish.mockClear();
    host = document.createElement("div"); document.body.append(host); ui = createRoot(host);
    await act(async () => { ui.render(<SvgPathEditor source={SRC} box={{ width: 200, height: 200 }} testid="e" label="icon" onFinish={onFinish} onCancel={vi.fn()} />); });
  });
  afterEach(() => { act(() => ui.unmount()); host.remove(); });
  const q = (id: string) => host.querySelector(`[data-testid="e-${id}"]`) as HTMLButtonElement | null;
  const click = (id: string, init: MouseEventInit = {}) => act(async () => { q(id)?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init })); });
  const key = (k: string, init: KeyboardEventInit = {}) => act(async () => { (document.activeElement ?? window).dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init })); });
  const rows = () => Array.from(host.querySelectorAll('[data-testid^="e-layer-"]')).map((el) => (el as HTMLElement).dataset.testid?.replace("e-layer-", ""));

  it("a click on a row, then Delete: the layer is gone; Ctrl+Z brings it back", async () => {
    await click("layer-o3");
    await key("Delete");
    expect(rows()).toEqual(["g0", "o2", "o1", "o0"]);
    await key("z", { ctrlKey: true });
    expect(rows()).toEqual(["o3", "g0", "o2", "o1", "o0"]);
  });

  it("🗑 in the panel's head deletes every marked row, a whole group too, and is off with none marked", async () => {
    expect(q("layers-delete")?.disabled).toBe(true);
    await click("layer-g0");
    expect(q("layers-delete")?.disabled).toBe(false);
    await click("layer-o0", { ctrlKey: true });
    await click("layers-delete");
    expect(rows()).toEqual(["o3"]);
    expect(q("layers-delete")?.disabled).toBe(true);
    await click("finish");
    expect(onFinish.mock.calls[0][0]).toBe('<svg viewBox="0 0 100 100"><rect x="50" y="50" width="10" height="10"/></svg>');
  });

  it("a held Delete takes only the first", async () => {
    await click("layer-o3");
    await key("Delete", { repeat: true });
    expect(rows()).toContain("o3");
  });
});
