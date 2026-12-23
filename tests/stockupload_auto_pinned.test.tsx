// @vitest-environment happy-dom
// ⏱ Auto upload is on: its line is pinned at the top of the app and there on every tab (2026-12-23, user: "if auto
// upload is on it should be pinned on top and be available cross tabs"). Off, it is back in its place in the Upload tab.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAppState, resetAppStore, setAppState } from "../src/state/appstore";
import { DEFAULT_AUTO, turnedOff, turnedOn } from "../src/stockupload/automodel";
import { getAuto, resetAuto, setAuto, setAutoState } from "../src/stockupload/autostore";
import Workbench from "../src/ui/Workbench";
import { settle } from "./helpers/quiet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("../src/batch/store", async (importOriginal) => ({ ...await importOriginal<typeof import("../src/batch/store")>(), saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) }));
vi.mock("../src/stockupload/autodriver", () => ({ autoTick: vi.fn(async () => undefined) })); // the clock runs, nothing is done

const HOUR = 3_600_000;
let host: HTMLDivElement;
let ui: Root;
const q = (id: string) => document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const pinned = () => q("stock-auto-mount")!.querySelector('[data-testid="stock-auto"]') !== null;
const inTab = () => q("stock-upload-shell")?.querySelector('[data-testid="stock-auto"]') != null;
const click = async (id: string) => { await act(async () => { q(id)!.click(); }); await settle(0); };
const start = async (tab: "sheets" | "generateSvg" | "stockUpload", on = true) => {
  setAppState({ tab });
  if (on) setAuto({ settings: DEFAULT_AUTO, state: { ...turnedOn(Date.now()), nextAt: Date.now() + HOUR } });
  await act(async () => { ui.render(<Workbench />); });
  await settle(0);
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 })));
  vi.stubGlobal("showDirectoryPicker", vi.fn());
  localStorage.clear();
  resetAppStore();
  resetAuto();
  host = document.createElement("div");
  document.body.append(host);
  ui = createRoot(host);
});
afterEach(() => { act(() => ui.unmount()); host.remove(); vi.unstubAllGlobals(); });

describe("Auto upload is on", () => {
  it("is pinned above the tabs from the first moment, whatever tab the page starts on, and stays on every tab", async () => {
    await start("generateSvg");
    expect([pinned(), inTab()]).toEqual([true, false]);
    expect(q("stock-auto-mount")!.closest("[hidden], main")).toBeNull(); // never inside a tab
    expect(q("stock-auto-clock")!.textContent).toMatch(/^(1:00:00|0:59:5\d)$/);
    for (const tab of ["tab-sheets", "tab-svg-builder", "tab-stock-upload"]) {
      await click(tab);
      expect([pinned(), inTab()]).toEqual([true, false]);
    }
    expect(document.querySelectorAll('[data-testid="stock-auto"]')).toHaveLength(1);
  });

  it("works from there: the next step now, and the settings over the tab that is open", async () => {
    await start("sheets");
    await click("stock-auto-now");
    expect(getAuto().state.nextAt).toBeLessThanOrEqual(Date.now());
    await click("stock-auto-open");
    expect(getAppState().tab).toBe("sheets");
    expect(q("stock-auto-dialog")!.closest("[hidden]")).toBeNull();
    await click("stock-auto-factories"); // the factory window belongs to the Upload tab
    expect(getAppState().tab).toBe("stockUpload");
    expect(q("stock-auto-dialog")).toBeNull();
  });

  it("turned off, it goes back to the Upload tab", async () => {
    await start("sheets");
    await click("stock-auto-stop");
    expect([pinned(), inTab()]).toEqual([false, true]);
    // What still ran then ends with an error: the user turned it off, so it does not come back on top.
    await act(async () => { setAutoState({ ...getAuto().state, last: { at: Date.now(), text: "Adobe submit stopped", err: true } }); });
    expect([pinned(), inTab()]).toEqual([false, true]);
  });

  it("turned off by itself, it stays on top and says why until it is closed", async () => {
    await start("sheets");
    await act(async () => { setAutoState(turnedOff(Date.now(), "Turned off after 3 failures in a row", true)); });
    expect(pinned()).toBe(true);
    expect(q("stock-auto-state")!.textContent).toBe("Off");
    expect(q("stock-auto-last")!.textContent).toMatch(/3 failures/);
    await click("stock-auto-hide");
    expect([pinned(), inTab()]).toEqual([false, true]);
    expect(q("stock-auto-last")!.textContent).toMatch(/3 failures/); // still told in the tab
  });
});

describe("Auto upload is off", () => {
  it("takes no room on top, also when it had turned itself off before the page was opened", async () => {
    setAutoState(turnedOff(Date.now() - HOUR, "Turned off after 3 failures in a row", true));
    await start("stockUpload", false);
    expect([pinned(), inTab()]).toEqual([false, true]);
    expect(q("stock-auto-hide")).toBeNull();
  });

  it("moves to the top when it is turned on", async () => {
    await start("stockUpload", false);
    await act(async () => { setAuto({ settings: DEFAULT_AUTO, state: turnedOn(Date.now()) }); });
    expect([pinned(), inTab()]).toEqual([true, false]);
  });
});
