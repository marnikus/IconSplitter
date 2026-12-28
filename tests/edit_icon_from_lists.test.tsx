// @vitest-environment happy-dom
// edit_icon_from_lists.test.tsx — ✎ Edit on an icon of SVG to upload and Upload (2026-12-28, docs/current/sor/edit-from-lists.md; user:
// "it opens the row item in Generate SVG with this item for quick changes, then a small arrow lets the user return to the
// same list in the other tab"). The folder holds fog and arch.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { getAppState, resetAppStore } from "../src/state/appstore";
import { goBack, startEdit } from "../src/state/editvisit";
import { setLibraryMode } from "../src/state/librarymode";
import { ROOT_KEYS } from "../src/state/tabroot";
import { clearUploadNamesInMemory } from "../src/upload/uploadnamestore";
import { settle, waitUntil } from "./helpers/quiet";
import { approvedUploadRoot, uploadPairId } from "./helpers/uploadroot";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const handles = vi.hoisted(() => new Map<string, unknown>());
vi.mock("../src/batch/store", async (importOriginal) => ({
  ...await importOriginal<typeof import("../src/batch/store")>(),
  saveHandles: vi.fn(async (k: string, v: unknown) => { handles.set(k, v); }),
  loadHandles: vi.fn(async (k: string) => handles.get(k) ?? null),
}));

const FOG = uploadPairId("architecture", "fog"), ARCH = uploadPairId("architecture", "arch");
let host: HTMLDivElement, ui: Root;
const q = (id: string) => host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const text = (id: string) => q(id)?.textContent ?? "";
const shown = (id: string) => q(id) !== null && q(id)!.closest("[hidden]") === null;
const svgRows = () => [FOG, ARCH].filter((id) => shown(`svg-row-${id}`));
const click = async (id: string) => {
  await waitUntil(() => q(id) !== null && (q(id) as HTMLButtonElement).disabled !== true, `${id} can be clicked`, 8000);
  await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await settle(0);
};
const uploadListed = () => waitUntil(() => shown(`upload-row-${FOG}`) && shown(`upload-row-${ARCH}`), "both icons are listed", 8000);

beforeEach(async () => {
  localStorage.clear(); handles.clear(); clearUploadNamesInMemory(); resetAppStore(); setLibraryMode("folder");
  vi.stubGlobal("showDirectoryPicker", vi.fn());
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 })));
  const root = await approvedUploadRoot();
  for (const key of [ROOT_KEYS.svg, ROOT_KEYS.upload]) handles.set(key, { source: root });
  host = document.body.appendChild(document.createElement("div")); ui = createRoot(host);
  await act(async () => { ui.render(<Workbench />); });
});
afterEach(async () => { await act(async () => { ui.unmount(); }); host.remove(); vi.unstubAllGlobals(); });

describe("✎ Edit in SVG to upload", () => {
  it("opens Generate SVG with this icon alone, whatever its list shows, and ← goes back to the list as it was", async () => {
    await click("tab-generate-svg");
    await waitUntil(() => svgRows().length === 2, "Generate SVG has both", 8000);
    await click(`svg-check-${ARCH}`);
    await click("tab-upload"); await uploadListed();
    await click(`upload-check-${ARCH}`);
    expect(q("edit-return")).toBeNull();
    const before = { upload: getAppState().upload, checked: getAppState().svg.checked };

    await click(`upload-edit-${FOG}`);
    await waitUntil(() => JSON.stringify(svgRows()) === JSON.stringify([FOG]), "only this icon", 8000);
    expect([getAppState().tab, getAppState().svg.activeId]).toEqual(["generateSvg", FOG]);
    expect(text("edit-return")).toBe("← SVG to upload");
    await waitUntil(() => /^✎ “fog.*” — only this icon is shown$/.test(text("edit-return-text")), "the line names it");
    expect(getAppState().svg.checked).toEqual(before.checked); // the checks of Generate SVG are not touched

    await click("edit-return");
    expect(getAppState().tab).toBe("upload");
    expect(getAppState().upload).toEqual(before.upload);
    expect(q("edit-return")).toBeNull();
    await click("tab-generate-svg");
    await waitUntil(() => svgRows().length === 2, "its list is whole again");
  }, 20_000);

  it("“Show all icons” stays there with the whole list; a click on a tab ends it too", async () => {
    await click("tab-upload"); await uploadListed();
    await click(`upload-edit-${FOG}`);
    await waitUntil(() => svgRows().length === 1, "only this icon", 8000);
    await click("edit-return-stay");
    await waitUntil(() => svgRows().length === 2 && q("edit-return") === null, "all of them");
    expect(getAppState().tab).toBe("generateSvg");
    await click("tab-upload"); await click(`upload-edit-${ARCH}`);
    await waitUntil(() => JSON.stringify(svgRows()) === JSON.stringify([ARCH]), "the other one");
    await click("tab-stock-upload");
    expect(q("edit-return")).toBeNull();
  }, 20_000);

  it("an icon that is not in the folder open in Generate SVG: the line says so, and the way back is there", async () => {
    await click("tab-upload"); await uploadListed();
    await act(async () => { startEdit({ to: "generateSvg", ids: ["pair_elsewhere"], name: "owl" }); });
    await waitUntil(() => /“owl” is not in the folder that is open here/.test(text("edit-return-text")), "it says why", 8000);
    expect(svgRows()).toEqual([]);
    await click("edit-return");
    expect(getAppState().tab).toBe("upload");
  }, 20_000);

  it("no folder is open in Generate SVG: the line asks for it, and the icon shows as soon as it is read", async () => {
    await click("tab-upload"); await uploadListed();
    const root = (handles.get(ROOT_KEYS.svg) as { source: unknown }).source;
    handles.clear(); // no tab to borrow one from either
    await click(`upload-edit-${FOG}`);
    await waitUntil(() => /^Open the folder of “fog.*” here first/.test(text("edit-return-text")), "it asks for the folder", 8000);
    vi.stubGlobal("showDirectoryPicker", vi.fn(async () => root));
    await click("svg-open-folder-empty");
    await waitUntil(() => JSON.stringify(svgRows()) === JSON.stringify([FOG]) && /only this icon/.test(text("edit-return-text")), "the icon", 8000);
  }, 20_000);

  it("the list is found at the same place, also when ✎ is clicked right after scrolling", async () => {
    await click("tab-upload"); await uploadListed();
    const main = q("app-main")!;
    await act(async () => { main.dispatchEvent(new Event("wheel")); main.scrollTop = 640; main.dispatchEvent(new Event("scroll")); });
    await click(`upload-edit-${FOG}`);
    const at = (el: Element | null, top: number, height = 0) => { if (el !== null) el.getBoundingClientRect = () => ({ top, height }) as DOMRect; };
    await waitUntil(() => q(`svg-row-${FOG}`) !== null, "its row"); // the row lies 900 px down the page, under a pinned bar of 100 px
    at(main, 0); at(q(`svg-row-${FOG}`), 900); at(q("svg-bulkbar-pin"), 0, 100);
    await waitUntil(() => main.scrollTop === 792, "the row is right under the pinned bar");
    await act(async () => { goBack(); });
    await waitUntil(() => main.scrollTop === 640, "back where it was");
  }, 20_000);

  it("the grid of small previews has the button too", async () => {
    await click("tab-upload"); await uploadListed();
    await click("upload-sheet-toggle");
    await waitUntil(() => q("upload-sheet") !== null, "the grid");
    await act(async () => { q(`upload-sheet-cell-${FOG}`)?.dispatchEvent(new MouseEvent("pointerover", { bubbles: true })); q(`upload-sheet-cell-${FOG}`)?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); });
    await click(`upload-sheet-edit-${FOG}`);
    await waitUntil(() => svgRows().length === 1, "only this icon", 8000);
    await click("edit-return");
    expect(shown("upload-sheet")).toBe(true); // the grid is still open
  }, 20_000);
});
