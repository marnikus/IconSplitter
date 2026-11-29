// pathedit_layers_panel.test.tsx — the Layers panel of edit mode (2026-11-29):
// a column on the right, against the window's edge, that lists every object with a small preview, inside
// the file's own <g> elements and the edit groups, topmost first — as in
// Illustrator or Figma. A click on a row selects it (Ctrl / Shift adds or
// removes), a click on a group or layer row selects everything in it, the
// selection made on the artboard is shown in the list, and the panel can be
// hidden (remembered on this device).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { arrangeSession } from "../src/lib/pathedit/layers";
import { layerRows, layerTree, objectThumb, ownersUnder, selectOwners, type LayerNode } from "../src/lib/pathedit/layertree";
import { IDENTITY, type PathModel } from "../src/lib/pathedit/model";
import { loadObjects } from "../src/lib/pathedit/objects";
import { newSession } from "../src/lib/pathedit/session";
import { splitSession } from "../src/lib/pathedit/split";
import { EDIT_SETTINGS_KEY, forgetEditSettings, getEditSettings } from "../src/svg/editsettings";
import SvgPathEditor from "../src/svg/pathedit/SvgPathEditor";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// 0: a red triangle "back"; a <g id="lines"> with 1: a path of two lines and 2: a <line>; 3: a rect on top
const SRC = '<svg viewBox="0 0 100 100"><path id="back" fill="red" d="M0 0L20 0L20 20Z"/>'
  + '<g id="lines" fill="none" stroke="#000" stroke-width="2"><path d="M0 0L20 0M0 10L20 10"/><line x1="0" y1="40" x2="20" y2="40"/></g>'
  + '<rect x="50" y="50" width="10" height="10"/></svg>';
const I = [IDENTITY, IDENTITY, IDENTITY, IDENTITY];
const model = (): PathModel => loadObjects(SRC, I);
/** The tree as nested labels: an object is "label#owner", a container is [label, [...children]]. */
type Shown = string | [string, Shown[]];
const shown = (nodes: LayerNode[]): Shown[] => nodes.map((n) => (n.kind === "object" ? `${n.label}#${n.owner}` : [`${n.kind}:${n.label}`, shown(n.children)]));

describe("the layer tree", () => {
  it("lists the objects inside the file's groups, topmost first, named by id or by kind", () => {
    expect(shown(layerTree(SRC, model()))).toEqual(["<Rect>#3", ["layer:lines", ["<Line>#2", "<Path>#1"]], "back#0"]);
  });

  it("follows the layer order of the session", () => {
    const s = arrangeSession(SRC, newSession(model(), [0]), "front");
    expect(shown(layerTree(SRC, s.model))).toEqual(["back#0", ["layer:lines", ["<Line>#2", "<Path>#1"]], "<Rect>#3"]);
  });

  it("shows an object split off inside its group, right above the shape it came from", () => {
    const s = splitSession({ ...newSession(model(), [1]), selection: [{ sub: 1, i: 0 }, { sub: 1, i: 1 }] });
    expect(shown(layerTree(SRC, s.model))).toEqual(["<Rect>#3", ["layer:lines", ["<Line>#2", "<Path>#4", "<Path>#1"]], "back#0"]);
  });

  it("a Fill-tool shape is a child of the root, above the group holding the shape it sits on; an emptied object is not listed", () => {
    const m = model();
    const filled: PathModel = { ...m, subs: [...m.subs.filter((x) => x.owner !== 3), { ...m.subs[0], owner: 4 }], paint: { 4: "#00FF00" }, adds: [{ owner: 4, above: 1 }] };
    expect(shown(layerTree(SRC, filled))).toEqual(["<Path>#4", ["layer:lines", ["<Line>#2", "<Path>#1"]], "back#0"]);
  });

  it("an edit group of siblings is a folder; members in different parents only carry the group's number", () => {
    const together = layerTree(SRC, { ...model(), groups: [[1, 2]] });
    expect(shown(together)).toEqual(["<Rect>#3", ["layer:lines", [["group:Group 1", ["<Line>#2", "<Path>#1"]]]], "back#0"]);
    const apart = layerTree(SRC, { ...model(), groups: [[0, 2]] });
    expect(shown(apart)).toEqual(["<Rect>#3", ["layer:lines", ["<Line>#2", "<Path>#1"]], "back#0"]);
    expect(apart[2]).toMatchObject({ kind: "object", owner: 0, group: 1 });
    expect(apart[1].kind === "layer" && apart[1].children[0]).toMatchObject({ owner: 2, group: 1 });
    expect(apart[0]).toMatchObject({ owner: 3, group: null });
    const rootPair = layerTree(SRC, { ...model(), groups: [[0, 3]] });
    expect(shown(rootPair)).toEqual([["group:Group 1", ["<Rect>#3", "back#0"]], ["layer:lines", ["<Line>#2", "<Path>#1"]]]);
  });

  it("flattens into rows with their depth, and names the objects under a row", () => {
    const tree = layerTree(SRC, model());
    expect(layerRows(tree).map((r) => [r.node.key, r.depth])).toEqual([["o3", 0], ["g0", 0], ["o2", 1], ["o1", 1], ["o0", 0]]);
    expect(ownersUnder(tree[1])).toEqual([2, 1]);
    expect(ownersUnder(tree[0])).toEqual([3]);
  });
});

describe("selecting from the list", () => {
  it("a click selects those objects alone, with no points picked", () => {
    const s = selectOwners({ ...newSession(model(), [0]), selection: [{ sub: 0, i: 0 }] }, [2, 1], false);
    expect(s.objects).toEqual([2, 1]);
    expect(s.selection).toEqual([]);
  });

  it("with Ctrl / Shift it adds them, or removes them when all are selected already", () => {
    const base = { ...newSession(model(), [0]), selection: [{ sub: 0, i: 0 }] };
    const added = selectOwners(base, [3], true);
    expect(added.objects).toEqual([0, 3]);
    expect(added.selection).toEqual([{ sub: 0, i: 0 }]);
    const removed = selectOwners(added, [0], true);
    expect(removed.objects).toEqual([3]);
    expect(removed.selection).toEqual([]);
  });
});

describe("an object's preview", () => {
  it("is its outline in a box fitted to it, drawn with its own fill and line", () => {
    const line = objectThumb(SRC, model(), 2);
    expect(line).toMatchObject({ d: "M0 40L20 40", fill: "none", stroke: "#000000", strokeWidth: 2 });
    const [x, y, w, h] = (line?.viewBox ?? "").split(" ").map(Number);
    expect(x).toBeLessThan(0);
    expect(y).toBeLessThan(40);
    expect(x + w).toBeGreaterThan(20);
    expect(y + h).toBeGreaterThan(40);
    expect(objectThumb(SRC, model(), 0)).toMatchObject({ fill: "red", stroke: "none" }); // a colour word is kept: the browser reads it
  });

  it("shows the session's colour, a split-off object like the shape it came from, and nothing for an empty object", () => {
    expect(objectThumb(SRC, { ...model(), paint: { 0: "#00FF00" } }, 0)).toMatchObject({ fill: "#00FF00" });
    const s = splitSession({ ...newSession(model(), [1]), selection: [{ sub: 1, i: 0 }, { sub: 1, i: 1 }] });
    expect(objectThumb(SRC, s.model, 4)).toMatchObject({ d: "M0 0L20 0", fill: "none", stroke: "#000000", strokeWidth: 2 });
    expect(objectThumb(SRC, model(), 9)).toBeNull();
  });
});

describe("the Layers panel", () => {
  let host: HTMLDivElement;
  let ui: Root;
  beforeEach(() => { localStorage.removeItem(EDIT_SETTINGS_KEY); forgetEditSettings(); host = document.createElement("div"); document.body.append(host); ui = createRoot(host); });
  afterEach(() => { act(() => ui.unmount()); host.remove(); });
  const q = (id: string) => host.querySelector(`[data-testid="e-${id}"]`) as HTMLElement | null;
  const mount = () => act(async () => { ui.render(<SvgPathEditor source={SRC} box={{ width: 200, height: 200 }} testid="e" label="icon" onFinish={vi.fn()} onCancel={vi.fn()} />); });
  const press = (id: string, init: MouseEventInit = {}) => act(async () => { q(id)?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init })); });
  const picked = () => Array.from(host.querySelectorAll('[data-testid^="e-layer-"][aria-selected="true"]')).map((el) => el.getAttribute("data-testid"));

  it("is shown on the right, against the window's edge, with a row and a preview per object, topmost first", async () => {
    await mount();
    const panel = q("layers") as HTMLElement;
    expect(panel).not.toBeNull();
    expect(host.querySelector(".svg-edit-stage")?.lastElementChild).toBe(panel);
    const css = readFileSync("src/index.css", "utf8");
    // pinned to the stage's right side, pulled over the surface's 16 px padding: flush with the window
    expect(css).toMatch(/\.svg-edit-layers \{[^}]*position: absolute;[^}]*right: -16px;/);
    expect(css).toMatch(/\.svg-edit-stage:has\(> \.svg-edit-layers\) \{ padding-right: \d+px; \}/);
    const rows = Array.from(panel.querySelectorAll('[data-testid^="e-layer-"]')).map((el) => el.getAttribute("data-testid"));
    expect(rows).toEqual(["e-layer-o3", "e-layer-g0", "e-layer-o2", "e-layer-o1", "e-layer-o0"]);
    expect(q("layer-o2")?.querySelector("svg path")?.getAttribute("d")).toBe("M0 40L20 40");
    expect(q("layer-o0")?.textContent).toContain("back");
    expect(picked()).toEqual([]);
  });

  it("a click on a row selects that object; Ctrl+click adds another; a click on a group row selects all in it", async () => {
    await mount();
    await press("layer-o3");
    expect(picked()).toEqual(["e-layer-o3"]);
    expect(q("pick")).toBeNull(); // the "click a shape" hint is gone: something is selected
    await press("layer-o0", { ctrlKey: true });
    expect(picked()).toEqual(["e-layer-o3", "e-layer-o0"]);
    await press("layer-g0");
    expect(picked()).toEqual(["e-layer-g0", "e-layer-o2", "e-layer-o1"]);
  });

  it("acts on what the list selected: Group makes a folder of the two rows", async () => {
    await mount();
    await press("layer-g0");
    await press("group");
    const rows = Array.from((q("layers") as HTMLElement).querySelectorAll('[data-testid^="e-layer-"]')).map((el) => el.getAttribute("data-testid"));
    expect(rows).toEqual(["e-layer-o3", "e-layer-g0", "e-layer-eg1", "e-layer-o2", "e-layer-o1", "e-layer-o0"]);
    expect(q("layer-eg1")?.textContent).toContain("Group 1");
  });

  it("its button sits right after the tail cutter's Apply", async () => {
    await mount();
    expect(q("cut-apply")?.nextElementSibling).toBe(q("layers-toggle"));
  });

  it("can be hidden and shown again, and that is remembered", async () => {
    await mount();
    expect(q("layers-toggle")?.getAttribute("aria-pressed")).toBe("true");
    await press("layers-toggle");
    expect(q("layers")).toBeNull();
    expect(q("layers-toggle")?.getAttribute("aria-pressed")).toBe("false");
    expect(JSON.parse(localStorage.getItem(EDIT_SETTINGS_KEY) ?? "{}").layers).toBe(false);
    forgetEditSettings();
    expect(getEditSettings().layers).toBe(false);
    await press("layers-toggle");
    expect(q("layers")).not.toBeNull();
    localStorage.setItem(EDIT_SETTINGS_KEY, JSON.stringify({ layers: "nope" }));
    forgetEditSettings();
    expect(getEditSettings().layers).toBe(true);
  });
});
