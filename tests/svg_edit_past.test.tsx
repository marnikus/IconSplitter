// svg_edit_past.test.tsx — Ctrl+Z in the edit window goes on into what was saved (2027-01-01, user: "if an icon was modified
// and saved it is impossible to undo"). The window owns the keyboard and its own undo starts empty at every opening, so a
// saved change could be taken back only in the list, after closing. Now, with nothing left to undo in the window:
// - a step made since the window was opened (save & next, decline & next) is undone in the app, and the window goes back to
//   that icon;
// - else the icon's drawing as it was before its last save is shown; Finish saves it as one new step, leaving drops it.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HistoryProvider, useHistoryActions } from "../src/state/HistoryProvider";
import { loadHistory } from "../src/state/historystore";
import { resetAppStore } from "../src/state/appstore";
import SvgEditModal from "../src/svg/pathedit/SvgEditModal";
import { closeSvgEditor, getSvgEditorId, openSvgEditor } from "../src/svg/pathedit/editmodalstore";
import { earlierDrawings } from "../src/svg/pathedit/editpast";
import { useSvgEditBinding } from "../src/svg/svgedit";
import { setEditSettings } from "../src/svg/editsettings";
import { toRow } from "../src/svg/rowmodel";
import type { SvgRow } from "../src/svg/types";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { settle, waitUntil } from "./helpers/quiet";

const applied = vi.hoisted(() => ({ recs: [] as Array<{ id: string; review: string }> }));
vi.mock("../src/svg/reviewundo", async (orig) => {
  const actual = await orig<typeof import("../src/svg/reviewundo")>();
  return { ...actual, applySvgReviewPatch: vi.fn(async (p: { recs: Array<{ id: string; review: string }> }) => { applied.recs.push(...p.recs); return true; }) };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SCALE = 10;
const ctm = () => ({ a: SCALE, b: 0, c: 0, d: SCALE, e: 0, f: 0, inverse: () => ({ a: 1 / SCALE, b: 0, c: 0, d: 1 / SCALE, e: 0, f: 0 }) });
const protos = () => ["Element", "SVGElement", "SVGGraphicsElement", "SVGGeometryElement", "SVGPathElement", "SVGSVGElement"]
  .map((n) => (globalThis as unknown as Record<string, { prototype: object } | undefined>)[n]?.prototype).filter((p): p is object => p !== undefined);
const SRC = '<svg viewBox="0 0 24 24"><path d="M2 2L12 2L12 12"/></svg>';
const MOVED = 'd="M2 2L14 4L12 12"', AGAIN = 'd="M2 2L16 6L12 12"';

let host: HTMLDivElement, ui: Root, dir: FakeDir;
beforeEach(() => {
  applied.recs = [];
  localStorage.clear(); resetAppStore(); setEditSettings({ autosave: false }); closeSvgEditor();
  for (const p of protos()) Object.defineProperty(p, "getScreenCTM", { configurable: true, writable: true, value: ctm });
  host = document.createElement("div"); document.body.append(host); ui = createRoot(host);
  dir = new FakeDir("root");
  rootRef.current = dir as never;
  for (const id of ["a", "b"]) dir.children.set(`${id}.svg`, new FakeFile(`${id}.svg`, SRC.length, 1000, SRC));
});
afterEach(() => { closeSvgEditor(); act(() => ui.unmount()); host.remove(); for (const p of protos()) delete (p as { getScreenCTM?: unknown }).getScreenCTM; });

function makeRow(id: string): SvgRow {
  const source = { id, stem: id, name: `${id}.png`, relPath: `${id}.png`, relDir: "", metaPath: `${id}.icon-splitter.json` };
  const ver = { version: 1, svgPath: `${id}.svg`, status: "generated" as const, review: "pending" as const, createdAt: "2026-11-19T00:00:00Z", model: "m", promptHash: "p", validation: { ok: true, errors: [], warnings: [], icons: 1 } };
  const meta = { schema: 1, pairId: id, ai: { relPath: `${id}.png`, fingerprint: "f" }, imagePreferred: null, imageVersions: [], versions: [ver], preferred: null, review: "pending" as const };
  return toRow(source as never, meta as never, false);
}
const ROWS = [makeRow("a"), makeRow("b")];
let undoInList: () => void = () => {};
const rootRef = { current: null as never };
function List() {
  const hist = useHistoryActions();
  undoInList = () => { void hist.undo(); };
  useSvgEditBinding(rootRef, hist);
  return <SvgEditModal rows={ROWS} rootRef={rootRef} rootToken={1} />;
}

const q = (sel: string) => host.querySelector(sel);
const fileOf = async (id: string) => (dir.children.get(`${id}.svg`) as FakeFile).text;
const keys = async (k: string, mods: KeyboardEventInit = {}) => { await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, ...mods })); }); await settle(); };
const undo = () => keys("z", { ctrlKey: true });
const redo = () => keys("Z", { ctrlKey: true, shiftKey: true });
const board = (id: string) => (q(`[data-testid=svg-edit-${id}]`) as HTMLElement | null)?.shadowRoot?.querySelector("svg path")?.getAttribute("d") ?? null;
const note = (id: string) => q(`[data-testid=svg-edit-${id}-past-note]`)?.textContent ?? "";
const open = async (id: string) => { await act(async () => { openSvgEditor(id); }); await waitUntil(() => q(`[data-testid=svg-edit-${id}-editor]`) !== null, `editor ${id}`); await settle(); };
const pointer = (t: EventTarget, type: string, x: number, y: number) => t.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, button: 0, clientX: x * SCALE, clientY: y * SCALE, pointerId: 1 }));
const drag = async (id: string, from: [number, number], to: [number, number]) => {
  const node = q(`[data-testid=svg-edit-${id}]`) as HTMLElement;
  await act(async () => { pointer(node, "pointerdown", ...from); pointer(node, "pointermove", ...to); pointer(node, "pointerup", ...to); });
};
const mount = async () => { await act(async () => { ui.render(<HistoryProvider><List /></HistoryProvider>); }); };
/** Edits the icon in the window and saves it: one step of the app. */
const editAndFinish = async (id: string, from: [number, number], to: [number, number]) => { await open(id); await drag(id, from, to); await keys("Enter"); expect(getSvgEditorId()).toBeNull(); };

describe("the icon opened again after it was saved", () => {
  it("Ctrl+Z shows the drawing before the save; Finish saves it as one new step", async () => {
    await mount();
    await editAndFinish("a", [12, 2], [14, 4]);
    expect(await fileOf("a")).toContain(MOVED);
    await open("a");
    await undo();
    expect(board("a")).toBe("M2 2L12 2L12 12");
    expect(note("a")).toContain("Finish");
    expect(await fileOf("a")).toContain(MOVED); // nothing is written before Finish
    await keys("Enter");
    expect(getSvgEditorId()).toBeNull();
    expect(await fileOf("a")).toBe(SRC);
    expect(loadHistory().entries).toHaveLength(2);
    await act(async () => { undoInList(); });
    await settle();
    expect(await fileOf("a")).toContain(MOVED);
  });

  it("each press goes one save further back, Ctrl+Shift+Z forward again; at the end it says so", async () => {
    await mount();
    await editAndFinish("a", [12, 2], [14, 4]);
    await editAndFinish("b", [12, 2], [14, 4]); // another icon in between is not touched
    await editAndFinish("a", [14, 4], [16, 6]);
    expect(await fileOf("a")).toContain(AGAIN);
    await open("a");
    await undo();
    expect(board("a")).toBe("M2 2L14 4L12 12");
    await undo();
    expect(board("a")).toBe("M2 2L12 2L12 12");
    await undo();
    expect(board("a")).toBe("M2 2L12 2L12 12");
    expect(note("a")).toContain("Nothing earlier");
    await redo(); await redo();
    expect(board("a")).toBe("M2 2L16 6L12 12");
    expect((q("[data-testid=svg-edit-a-finish]") as HTMLButtonElement).disabled).toBe(true); // the saved drawing again
    expect(await fileOf("b")).toContain(MOVED);
    expect(loadHistory().index).toBe(2);
  });

  it("the window's own changes are undone first, and Redo never throws a new change away", async () => {
    await mount();
    await editAndFinish("a", [12, 2], [14, 4]);
    await open("a");
    await undo();
    await drag("a", [12, 2], [16, 6]);
    await redo();
    expect(board("a")).toBe("M2 2L16 6L12 12");
    await undo(); // the drag
    expect(board("a")).toBe("M2 2L12 2L12 12");
  });

  it("selecting in the window is undone first too, then what was saved", async () => {
    await mount();
    await editAndFinish("a", [12, 2], [14, 4]);
    await open("a");
    await keys("Escape"); // the one shape is let go: a selection step
    await undo();
    expect(board("a")).toBe("M2 2L14 4L12 12");
    await undo();
    expect(board("a")).toBe("M2 2L12 2L12 12");
  });

  it("leaving asks, and Discard keeps what is saved", async () => {
    await mount();
    await editAndFinish("a", [12, 2], [14, 4]);
    await open("a");
    await undo();
    await keys("Escape"); // ends the selection of the one shape
    await keys("Escape");
    expect(q("[data-testid=svg-edit-a-leave]")).not.toBeNull();
    await act(async () => { (q("[data-testid=svg-edit-a-leave-discard]") as HTMLButtonElement).click(); });
    expect(await fileOf("a")).toContain(MOVED);
    expect(loadHistory().entries).toHaveLength(1);
  });

  it("a held Ctrl+Z stops at the window's own changes", async () => {
    await mount();
    await editAndFinish("a", [12, 2], [14, 4]);
    await open("a");
    await keys("z", { ctrlKey: true, repeat: true });
    expect(board("a")).toBe("M2 2L14 4L12 12");
  });
});

describe("after save & next and decline & next", () => {
  it("Ctrl+Z takes the approval back and then the drawing, and the window goes back to that icon", async () => {
    await mount();
    await open("a");
    await drag("a", [12, 2], [14, 4]);
    await keys("S", { ctrlKey: true, shiftKey: true });
    await waitUntil(() => q("[data-testid=svg-edit-b-editor]") !== null, "editor b");
    await settle();
    await undo();
    expect(applied.recs.at(-1)).toMatchObject({ id: "a", review: "pending" });
    expect(getSvgEditorId()).toBe("a");
    expect(note("a")).toContain("Undone: Approve a SVG v1");
    await undo();
    expect(await fileOf("a")).toBe(SRC);
    expect(board("a")).toBe("M2 2L12 2L12 12");
    await redo();
    expect(await fileOf("a")).toContain(MOVED);
    expect(board("a")).toBe("M2 2L14 4L12 12");
  });

  it("a declined icon comes back, also with a Russian keyboard", async () => {
    await mount();
    await open("a");
    await keys("X", { ctrlKey: true, shiftKey: true });
    await waitUntil(() => q("[data-testid=svg-edit-b-editor]") !== null, "editor b");
    await settle();
    await keys("я", { code: "KeyZ", ctrlKey: true });
    expect(applied.recs.at(-1)).toMatchObject({ id: "a", review: "pending" });
    expect(getSvgEditorId()).toBe("a");
  });

  it("a step made before the window was opened is not undone behind it", async () => {
    await mount();
    await editAndFinish("b", [12, 2], [14, 4]);
    await open("a");
    await undo();
    expect(await fileOf("b")).toContain(MOVED);
    expect(getSvgEditorId()).toBe("a");
    expect(note("a")).toContain("Nothing earlier");
  });
});

describe("earlierDrawings", () => {
  const e = (type: string, svgPath: string, before: string, after: string) => ({ id: "h", type, label: "", at: "", origin: "", ids: ["x"], v: 2, before: { svgPath, markup: before }, after: { svgPath, markup: after } });
  it("follows one icon's own saves back, also those of the builder and of a run over several files, and only applied ones", () => {
    const many = { ...e("svgEdit", "", "", ""), before: { files: [{ svgPath: "y.svg", markup: "0" }, { svgPath: "x.svg", markup: "1" }] }, after: { files: [{ svgPath: "y.svg", markup: "9" }, { svgPath: "x.svg", markup: "2" }] } };
    const entries = [many, e("svgEdit", "y.svg", "2", "3"), e("builderSvgEdit", "x.svg", "2", "3"), e("svgEdit", "x.svg", "3", "4")];
    expect(earlierDrawings({ entries, index: 3 }, "x.svg", "4")).toEqual(["3", "2", "1"]);
    expect(earlierDrawings({ entries, index: 2 }, "x.svg", "3")).toEqual(["2", "1"]);
    expect(earlierDrawings({ entries, index: 3 }, "x.svg", "drawn elsewhere")).toEqual([]);
  });
});
