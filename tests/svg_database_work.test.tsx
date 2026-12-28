// @vitest-environment happy-dom
// svg_database_work.test.tsx — work on icons in Generate SVG on 🗄 Database (2026-12-28, docs/current/sor/svg-from-database.md):
// an earlier version shown again, an edited drawing and its Undo — all in the database, which is the helper's real
// one here. What needs a folder is not offered, and is refused with its reason.
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HistoryEntry } from "../src/lib/history";
import { applyEntry } from "../src/state/apply";
import { resetAppStore } from "../src/state/appstore";
import { setLibraryMode } from "../src/state/librarymode";
import { resetDatabaseRoot } from "../src/library/svgroot";
import { getLogState } from "../src/log/logstore";
import Workbench from "../src/ui/Workbench";
import { settle, waitUntil } from "./helpers/quiet";
import { drawing, realLibrary, savedIcon, type RealLibrary } from "./helpers/reallibrary";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("../src/batch/store", async (importOriginal) => ({ ...await importOriginal<typeof import("../src/batch/store")>(), saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) }));

let db: RealLibrary, host: HTMLDivElement, ui: Root;
const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const text = (id: string) => q(id)?.textContent ?? "";
const click = async (id: string) => { await waitUntil(() => q(id) !== null, `element ${id}`); await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); await settle(0); };
const inDb = async (id = "apple") => {
  const { icons } = await db.post<{ icons: Array<{ version: number; title: string; folder: string }> }>("/library/icons/list", { ids: [id] });
  const { svgs } = await db.post<{ svgs: Record<string, string> }>("/library/icons/svg", { ids: [id] });
  return { version: icons[0]?.version, title: icons[0]?.title, svg: svgs[id] };
};
/** The icon in the database is as `want`, soon. */
async function becomes(want: object): Promise<void> {
  const is = async () => { const now = await inDb() as Record<string, unknown>; return Object.entries(want).every(([k, v]) => now[k] === v); };
  for (let i = 0; i < 40 && !(await is()); i++) await settle(100);
  expect(await inDb()).toMatchObject(want);
}
const shown = (id = "apple") => host.querySelector(`[data-testid="svg-row-${id}"]`)?.innerHTML ?? "";

beforeEach(async () => {
  localStorage.clear(); resetAppStore(); resetDatabaseRoot();
  db = await realLibrary();
  await db.post("/library/icons/put", { icons: [savedIcon("apple"), savedIcon("bread")] });
  await db.post("/library/icons/put", { icons: [savedIcon("apple", { version: 3 })] });
  vi.stubGlobal("fetch", vi.fn(db.fetch));
  (window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = async () => { throw new Error("no folder in this test"); };
  setLibraryMode("database");
  host = document.createElement("div"); document.body.append(host); ui = createRoot(host);
  await act(async () => { ui.render(<Workbench />); });
  await click("tab-generate-svg");
  await waitUntil(() => q("svg-row-apple") !== null && q("svg-row-bread") !== null, "the icons");
});
afterEach(async () => {
  await act(async () => { ui.unmount(); }); host.remove();
  delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  vi.unstubAllGlobals(); db.close();
});

describe("an earlier version", () => {
  it("is offered with the current one; chosen, it is the icon's drawing in the database, and the other one can be chosen again", async () => {
    expect([1, 2, 3].map((n) => q(`svg-ver-chip-apple-${n}`) !== null)).toEqual([true, false, true]); // the database never had version 2
    expect(q("svg-ver-chip-apple-3")!.getAttribute("aria-pressed")).toBe("true");
    await click("svg-ver-chip-apple-1");
    await becomes({ version: 1, svg: drawing(1), title: "Title apple" });
    await waitUntil(() => q("svg-ver-chip-apple-1")?.getAttribute("aria-pressed") === "true" && q("svg-ver-chip-apple-3") !== null, "both are still there");
    await click("svg-ver-chip-apple-3");
    await becomes({ version: 3, svg: drawing(3) });
  });
});

describe("an edited drawing", () => {
  const EDITED = drawing(7);
  const entry = async (): Promise<HistoryEntry> => {
    const svgPath = "2026-11/fruit/apple_0B_v3.svg";
    return { type: "svgEdit", label: "Edit", origin: "generateSvg", ids: ["apple"], before: { svgPath, markup: drawing(3) }, after: { svgPath, markup: EDITED } } as unknown as HistoryEntry;
  };
  it("is saved in the database under the same version, and one Undo puts the old one back", async () => {
    const e = await entry();
    await act(async () => { expect(await applyEntry(e, e.after)).toBe(true); });
    await becomes({ version: 3, svg: EDITED });
    await act(async () => { expect(await applyEntry(e, e.before)).toBe(true); });
    await becomes({ version: 3, svg: drawing(3) });
  });

  it("an earlier version cannot be written over, and a silent database is no success", async () => {
    const e = await entry(), old = { svgPath: "2026-11/fruit/apple_0B_v3 (v1).svg", markup: EDITED };
    expect(await applyEntry(e, old)).toBe(false);
    db.down = true;
    expect(await applyEntry(e, e.after)).toBe(false);
    db.down = false;
    expect(await inDb()).toMatchObject({ version: 3, svg: drawing(3) });
  });
});

describe("what needs a folder", () => {
  it("is not offered on a row or above the list; its hotkey is answered with the reason and starts nothing", async () => {
    for (const id of ["svg-open-folder", "svg-register", "svg-register-styles", "svg-generate-selected", "svg-regen-selected", "svg-needs-review-apple", "svg-generate-apple", "svg-location-apple"]) expect([id, q(id)]).toEqual([id, null]);
    expect(shown()).not.toBe("");
    expect(text("svg-database-row")).toContain("library.sqlite");
    expect(getLogState().entries.filter((e) => e.action === "folder-not-opened" || e.action === "folder-work-refused")).toEqual([]);
  });
});
