// created_range_upload_ui.test.tsx — SVG to upload's "Created" From–to filter and created sort (2026-12-29,
// user: "add in tabs new sorting option (date creating - range to sort group of created icons)"). Created =
// the svg-created rule (lib/createdtime): the shown SVG version's own file time, else when it was finished,
// else when it was asked for. The real panel and the real scan; no provider is called (fetch counts calls).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { serializePairMeta } from "../src/lib/pairmeta";
import { pairId } from "../src/lib/pairing";
import { forgetRestoreNote } from "../src/upload/jobstore";
import { resetLogStore } from "../src/log/logstore";
import UploadPanel from "../src/upload/UploadPanel";
import { resetAppStore } from "../src/state/appstore";
import { clearKnownRoots } from "../src/lib/knownroots";
import { HistoryProvider } from "../src/state/HistoryProvider";
import { LIST_VIEW_KEYS } from "../src/state/listviewstore";
import { BinDir, BinFile } from "./helpers/binfakefs";
import { minimalJpeg } from "./helpers/minijpeg";
import { pairFile } from "./helpers/pairfile";
import { svgVersion } from "./helpers/svgpair";
import { settle as quietSettle, waitUntil } from "./helpers/quiet";
import { setDay } from "./helpers/createdrange";

vi.mock("../src/lib/library/client", async (real) => ({
  ...(await real<typeof import("../src/lib/library/client")>()), savedPackages: async () => ({ ok: false, reason: "no helper" }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const stored = new Map<string, unknown>();
vi.mock("../src/batch/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/batch/store")>();
  return {
    ...actual,
    saveHandles: vi.fn(async (name: string, handles: unknown) => { stored.set(name, handles); }),
    loadHandles: vi.fn(async (name: string) => stored.get(name) ?? null),
  };
});
(window as unknown as { showDirectoryPicker?: () => Promise<unknown> }).showDirectoryPicker = () => Promise.reject(new Error("no picker"));

const DIR = "architecture";
const id = (name: string) => pairId(DIR, name, "");
const [FOG, ARCH, COURT, DUNE] = ["fog", "arch", "court", "dune"].map(id);
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M2 2h20v20H2z"/></svg>`;
const local = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).toISOString();

/** fog finished 1 Dec; arch registered from a file made 10 Jun 2025 (its run says 20 Dec — the file wins); court finished 15 Dec; dune has no time. */
const TIMES: Record<string, { completedAt: string | null; requestedAt: string; fileTime?: string }> = {
  fog: { completedAt: local(2026, 12, 1), requestedAt: local(2026, 12, 1, 9) },
  arch: { completedAt: local(2026, 12, 20), requestedAt: local(2026, 12, 20), fileTime: local(2025, 6, 10) },
  court: { completedAt: null, requestedAt: local(2026, 12, 15) },
  dune: { completedAt: null, requestedAt: "" },
};

function makeRoot(): BinDir {
  const root = new BinDir("split_root");
  const dir = new BinDir(DIR);
  for (const [name, times] of Object.entries(TIMES)) {
    const version = { ...svgVersion(`${DIR}/${name}_AI.svg`, { version: 1, review: "approved" }), ...times };
    const meta = pairFile(DIR, `${name}_AI.png`, { id: id(name), versions: [version] });
    dir.children.set(`${name}_AI.png`, new BinFile(`${name}_AI.png`, "ai", 3100));
    dir.children.set(`${name}_AI.svg`, new BinFile(`${name}_AI.svg`, SVG, 3400));
    dir.children.set(`${name}_AI.svg.json`, new BinFile(`${name}_AI.svg.json`, serializePairMeta(meta), 3300));
  }
  root.children.set(DIR, dir);
  return root;
}

let host: HTMLDivElement;
let ui: Root;
const q = (sel: string) => host.querySelector(sel) as HTMLElement | null;
const text = (sel: string) => q(sel)?.textContent ?? "";
const settle = () => quietSettle(0);
const rows = () => [...host.querySelectorAll("[data-testid^='upload-row-'][role='listitem']")].map((r) => r.getAttribute("data-testid")!.slice("upload-row-".length));

async function click(sel: string): Promise<void> {
  await waitUntil(() => q(sel) !== null, sel, 8000);
  await act(async () => { q(sel)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await settle();
}
async function sort(value: string): Promise<void> {
  await act(async () => {
    const el = q("[data-testid=upload-sort]") as HTMLSelectElement;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(el, value);
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await settle();
}
async function range(from: string, to: string): Promise<void> {
  if (q("[data-testid=upload-created-range-menu]") === null) await click("[data-testid=upload-created-range]");
  if (!(q("[data-testid=upload-created-range-clear]") as HTMLButtonElement).disabled) await click("[data-testid=upload-created-range-clear]"); // a fresh range: From after the old To would swap
  await setDay(host, "upload-created-range-from", from);
  await setDay(host, "upload-created-range-to", to);
}
async function mount(): Promise<void> {
  stored.set("__upload__", { source: makeRoot() });
  await act(async () => { ui = createRoot(host); ui.render(<HistoryProvider><UploadPanel /></HistoryProvider>); });
  await waitUntil(() => q("[data-testid=upload-audit]") !== null, "the scan", 8000);
  await waitUntil(() => q("[data-testid=upload-busy]") === null && rows().length === 4, "the rows", 8000);
  await settle();
}

beforeEach(() => {
  localStorage.clear();
  stored.clear();
  clearKnownRoots();
  resetAppStore();
  resetLogStore();
  forgetRestoreNote();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => ({ fillStyle: "", fillRect: () => undefined, drawImage: () => undefined } as never));
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, cb: BlobCallback) {
    cb(new Blob([minimalJpeg(this.width, this.height) as BlobPart], { type: "image/jpeg" }));
  });
  vi.stubGlobal("Image", class { src = ""; naturalWidth = 24; naturalHeight = 24; decode() { return Promise.resolve(); } });
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  host = document.createElement("div");
  document.body.appendChild(host);
});

afterEach(() => {
  act(() => ui.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("SVG to upload: Created From–to", () => {
  it("hides the icons created outside the range and those with no time; Showing N of M", async () => {
    await mount();
    expect(text("[data-testid=upload-created-range]")).toMatch(/any/);
    await range("2026-12-01", "2026-12-15");
    expect(rows().sort()).toEqual([COURT, FOG].sort());
    expect(text("[data-testid=upload-shown]")).toBe("Showing 2 of 4");
    await range("2025-06-10", "2025-06-10"); // arch: its own file time, not when it was registered
    expect(rows()).toEqual([ARCH]);
    await click("[data-testid=upload-created-range-clear]");
    expect(rows()).toHaveLength(4); // "any" shows dune, which has no time
  });

  it("the selection follows the shown rows; Invert acts on them; × Clear filters resets the range and the hidden checks count again", async () => {
    await mount();
    await click("[data-testid=upload-select-visible]");
    expect(text("[data-testid=upload-selected-count]")).toBe("4 selected");
    await range("2026-12-01", "2026-12-15");
    expect(text("[data-testid=upload-selected-count]")).toBe("2 selected");
    await click("[data-testid=upload-invert-selection]");
    expect(text("[data-testid=upload-selected-count]")).toBe("0 selected");
    await click("[data-testid=upload-check-all]");
    expect(text("[data-testid=upload-selected-count]")).toBe("2 selected");
    await click("[data-testid=upload-clear-filters]");
    expect(text("[data-testid=upload-created-range]")).toMatch(/any/);
    expect(rows()).toHaveLength(4);
    expect(text("[data-testid=upload-selected-count]")).toBe("4 selected");
  });

  it("the range and the created sort are remembered across a reload", async () => {
    await mount();
    await range("2026-12-10", "2026-12-31");
    await sort("created-oldest");
    expect(JSON.parse(localStorage.getItem(LIST_VIEW_KEYS.upload)!)).toMatchObject({ filter: { created: { from: "2026-12-10", to: "2026-12-31" } }, sort: "created-oldest" });
    act(() => ui.unmount());
    resetAppStore();
    stored.set("__upload__", { source: makeRoot() });
    await act(async () => { ui = createRoot(host); ui.render(<HistoryProvider><UploadPanel /></HistoryProvider>); });
    await waitUntil(() => rows().length === 1, "the remembered range", 8000);
    expect(rows()).toEqual([COURT]);
    expect((q("[data-testid=upload-sort]") as HTMLSelectElement).value).toBe("created-oldest");
  });

  it("Sort: newest or oldest created first; no time last both ways", async () => {
    await mount();
    await sort("created-newest");
    expect(rows()).toEqual([COURT, FOG, ARCH, DUNE]);
    await sort("created-oldest");
    expect(rows()).toEqual([ARCH, FOG, COURT, DUNE]);
  });
});
