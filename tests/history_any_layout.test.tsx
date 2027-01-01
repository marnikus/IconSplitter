// history_any_layout.test.tsx — Undo works whatever the keyboard is set to, and one undo that fails does not end them all
// (2027-01-01, user: "if I removed an icon it is impossible to undo"). Two causes of the same silence:
// 1. on a Russian keyboard the Z key types "я": Ctrl+Z was not taken for an undo;
// 2. an undo the database refused by throwing left the history "busy" — every later press did nothing, without a word.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HistoryApi } from "../src/state/HistoryProvider";
import { historyKeyOf } from "../src/lib/shortcutkeys";
import { loadHistory } from "../src/state/historystore";
import { resetAppStore } from "../src/state/appstore";
import { mountHistory, type HistoryHarness } from "./helpers/historymount";

const applied = vi.hoisted(() => ({ run: async (): Promise<boolean> => true }));
vi.mock("../src/state/apply", () => ({ applyEntry: vi.fn(() => applied.run()) }));

let h: HistoryHarness;
let api: HistoryApi;
beforeEach(() => { localStorage.clear(); resetAppStore(); applied.run = async () => true; h = mountHistory((a) => { api = a; }); });
afterEach(() => h.unmount());

const edit = (n: number) => act(() => api.push({ type: "svgEdit", label: `Edit ${n}`, origin: "generateSvg", ids: [`i${n}`], before: { n: n - 1 }, after: { n } }));
const press = (init: KeyboardEventInit) => act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { ctrlKey: true, bubbles: true, ...init })); });
const error = () => h.q("[data-testid='hist-error']")?.textContent ?? null;

describe("undo and redo on any keyboard layout", () => {
  it("the physical key counts when the layout has no Latin letters", () => {
    const key = (init: KeyboardEventInit) => new KeyboardEvent("keydown", { ctrlKey: true, ...init });
    expect(historyKeyOf(key({ key: "я", code: "KeyZ" }))).toBe("undo");
    expect(historyKeyOf(key({ key: "Я", code: "KeyZ", shiftKey: true }))).toBe("redo");
    expect(historyKeyOf(key({ key: "н", code: "KeyY" }))).toBe("redo");
    expect(historyKeyOf(key({ key: "я", code: "KeyZ", repeat: true }))).toBe("ignore");
    // a Latin layout keeps its own letters: on a Czech one Z and Y stand the other way round
    expect(historyKeyOf(key({ key: "z", code: "KeyY" }))).toBe("undo");
    expect(historyKeyOf(key({ key: "y", code: "KeyZ" }))).toBe("redo");
    expect(historyKeyOf(key({ key: "ф", code: "KeyA" }))).toBeNull();
  });

  it("Ctrl+я takes the last step back, Ctrl+Shift+Я brings it again", async () => {
    edit(1);
    await press({ key: "я", code: "KeyZ" });
    expect(loadHistory().index).toBe(-1);
    await press({ key: "Я", code: "KeyZ", shiftKey: true });
    expect(loadHistory().index).toBe(0);
  });
});

describe("an undo that fails by throwing", () => {
  it("says why, leaves the step where it is, and the next press works", async () => {
    edit(1);
    applied.run = async () => { throw new Error("1 decision(s) could not be saved — the helper does not answer"); };
    await press({ key: "z" });
    expect(error()).toContain("the helper does not answer");
    expect(loadHistory().index).toBe(0);
    applied.run = async () => true;
    await press({ key: "z" });
    expect(error()).toBeNull();
    expect(loadHistory().index).toBe(-1);
  });

  it("undo() tells its caller whether the step was taken back", async () => {
    edit(1);
    applied.run = async () => false;
    await act(async () => { expect(await api.undo()).toBe(false); });
    applied.run = async () => true;
    await act(async () => { expect(await api.undo()).toBe(true); });
    await act(async () => { expect(await api.undo()).toBe(false); }); // nothing left
  });
});
