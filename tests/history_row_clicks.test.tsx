// history_row_clicks.test.tsx — looking at rows is no step of the history (2027-01-01, user: "if I removed an icon it is
// impossible to undo"). Each plain click on a row was a step: after a removal and three clicks Undo had to be pressed four
// times, 54 of the user's 100 steps were clicks, a click threw Redo away — and a click that remembered the removed row was
// refused for ever, so nothing before it could be undone at all.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseTimeline, type HistoryEntry } from "../src/lib/history";
import { selectionPayloads } from "../src/lib/selectiondelta";
import { applyEntry } from "../src/state/apply";
import { getAppState, patchSvg, resetAppStore } from "../src/state/appstore";
import type { HistoryApi, NewEntry } from "../src/state/HistoryProvider";
import { loadHistory } from "../src/state/historystore";
import { rememberListTargets, resetListTargets } from "../src/state/listtargets";
import { mountHistory, type HistoryHarness } from "./helpers/historymount";

interface Sel { checked: string[]; anchor: string | null; active: string | null }
const sel = (active: string | null, checked: string[] = []): Sel => ({ checked, anchor: active, active });
function step(before: Sel, after: Sel, label = "Select row", type = "svgChecked"): NewEntry {
  const p = selectionPayloads(before, after);
  return { type, label, origin: "generateSvg", ids: p.ids, before: p.before, after: p.after };
}
const check = (n: number): NewEntry => step(sel(null), sel(null, [`c${n}`]), `Check ${n}`);

let h: HistoryHarness;
let api: HistoryApi;
beforeEach(() => { localStorage.clear(); resetAppStore(); resetListTargets(); h = mountHistory((a) => { api = a; }); });
afterEach(() => { h.unmount(); resetListTargets(); });
const labels = () => loadHistory().entries.map((e) => e.label);

describe("a click that only moves the active row", () => {
  it("is not recorded, in any list, and leaves the last real step the next to undo", () => {
    act(() => api.push(check(1)));
    for (const type of ["svgChecked", "uploadChecked", "stockUploadChecked", "batchChecked", "checked"]) act(() => api.push(step(sel("a"), sel("b"), "Select row", type)));
    act(() => api.pushGesture(step(sel("b"), sel("c"), "Move active row")));
    expect(labels()).toEqual(["Check 1"]);
    expect(h.q("[data-testid='hist-label']")?.textContent).toBe("Undo: Check 1");
  });

  it("keeps Redo", async () => {
    act(() => api.push(check(1)));
    await h.click("[data-testid='hist-undo']");
    act(() => api.push(step(sel("a"), sel("b"))));
    expect(h.btn("[data-testid='hist-redo']").disabled).toBe(false);
  });

  it("a click that changes what is checked is a step, as before", () => {
    act(() => api.push(step(sel("a"), sel("b", ["b"]), "Select range")));
    expect(labels()).toEqual(["Select range"]);
  });
});

describe("a history saved before", () => {
  const entry = (e: NewEntry, n: number): HistoryEntry => ({ ...e, id: `h${n}`, at: "2027-01-01T10:00:00.000Z", v: 2 });
  const saved = (index: number) => JSON.stringify({ v: 2, index, entries: [
    entry(step(sel("a"), sel("b")), 0), entry(check(1), 1), entry(step(sel("b"), sel("c")), 2), entry(check(2), 3), entry(step(sel("c"), sel("d")), 4),
  ] });

  it("loses its clicks, and the place in it stays between the same real steps", () => {
    const read = (index: number) => { const t = parseTimeline(saved(index)); return [t.entries.map((e) => e.label).join(), t.index]; };
    expect(read(4)).toEqual(["Check 1,Check 2", 1]);
    expect(read(3)).toEqual(["Check 1,Check 2", 1]);
    expect(read(2)).toEqual(["Check 1,Check 2", 0]); // Check 2 was undone: it is the next redo
    expect(read(0)).toEqual(["Check 1,Check 2", -1]);
    expect(read(-1)).toEqual(["Check 1,Check 2", -1]);
  });
});

describe("a step that names a row that is gone", () => {
  const applied = (s: NewEntry, side: "before" | "after") => applyEntry({ ...s, id: "h", at: "", v: 2 } as HistoryEntry, s[side]);

  it("puts back what is still there instead of being refused for ever", async () => {
    rememberListTargets("generateSvg", ["a", "b"]);
    patchSvg({ checked: [], activeId: "b", anchorId: "b" });
    const s = step(sel("gone", ["a", "gone"]), sel("b"), "Deselect all");
    await expect(applied(s, "before")).resolves.toBe(true);
    expect(getAppState().svg).toMatchObject({ checked: ["a"], activeId: null, anchorId: null });
  });
});
