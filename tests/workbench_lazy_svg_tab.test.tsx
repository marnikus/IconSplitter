// @vitest-environment happy-dom
// workbench_lazy_svg_tab.test.tsx — a reload on another tab does not start
// Generate SVG's folder scan (2026-12-16, user's screenshot: the Upload tab
// waiting on "Scanning export/ folders…" while the top bar said "Scanning
// approved sources… — Generate SVG"). Generate SVG was the one folder tab
// mounted from the start, so its scan of the same folders ran beside the tab
// the user was actually on. Now it mounts on its first visit, like SVG to
// upload, SVG builder and Upload — and then stays mounted (a run must not stop).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { resetAppStore, setAppState } from "../src/state/appstore";
import { DEFAULT_AUTO, turnedOn } from "../src/stockupload/automodel";
import { resetAuto, setAuto } from "../src/stockupload/autostore";
import { settle } from "./helpers/quiet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("../src/batch/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/batch/store")>();
  return { ...actual, saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) };
});

let host: HTMLDivElement;
let ui: Root;
const q = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
/** Whether anything of Generate SVG is mounted inside its shell. */
const svgMounted = () => q("svg-shell")!.childElementCount > 0;
const click = async (id: string) => {
  await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await settle(0);
};

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 })));
  localStorage.clear();
  resetAppStore();
  host = document.createElement("div");
  document.body.appendChild(host);
  ui = createRoot(host);
});
afterEach(() => { act(() => ui.unmount()); host.remove(); vi.unstubAllGlobals(); });

describe("the Upload tab", () => {
  it("is mounted on its first visit — but at once while Auto upload is on, whatever tab the page starts on", async () => {
    setAppState({ tab: "generateSvg" });
    await act(async () => { ui.render(<Workbench />); });
    await settle(0);
    expect(q("stock-upload-shell")).toBeNull();
    act(() => ui.unmount());
    setAuto({ stock: "adobe-stock", settings: DEFAULT_AUTO, state: turnedOn(Date.now()) });
    ui = createRoot(host);
    await act(async () => { ui.render(<Workbench />); });
    await settle(0);
    expect(q("stock-upload-shell")!.hidden).toBe(true);
    expect(q("stock-upload-shell")!.childElementCount).toBeGreaterThan(0);
    act(() => ui.unmount());
    resetAuto();
    ui = createRoot(host);
  });
});

describe("Generate SVG mounts on its first visit", () => {
  it("is not mounted while the page starts on the Upload tab; once visited it stays", async () => {
    setAppState({ tab: "stockUpload" });
    await act(async () => { ui.render(<Workbench />); });
    await settle(0);
    expect(q("stock-upload-shell")).not.toBeNull();
    expect(q("svg-shell")).not.toBeNull(); // its place is there
    expect(svgMounted()).toBe(false); // …but nothing of it runs yet
    await click("tab-generate-svg");
    expect(svgMounted()).toBe(true);
    await click("tab-stock-upload");
    expect(svgMounted()).toBe(true); // hidden, still mounted
    expect(q("svg-shell")!.hidden).toBe(true);
  });

  it("is mounted at once when the page starts on it", async () => {
    setAppState({ tab: "generateSvg" });
    await act(async () => { ui.render(<Workbench />); });
    await settle(0);
    expect(svgMounted()).toBe(true);
  });
});
