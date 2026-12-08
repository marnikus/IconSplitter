// @vitest-environment happy-dom
// svg_builder_list_restore_ui.test.tsx — the app START after a save that
// localStorage refused (2026-12-08, user: "first restart reset it and I need to
// register all again"): the builder shows the artboards the browser's database
// kept, not the older list localStorage brings back.
import "fake-indexeddb/auto";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { resetAppStore } from "../src/state/appstore";
import * as safe from "../src/state/safestorage";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newArtboard, type FinalArtboard } from "../src/lib/svgBuilder/artboards";
import { newTemplate } from "../src/lib/svgBuilder/templates";
import { saveArtboards } from "../src/svgBuilder/artboardstore";
import { listBackupsSettled } from "../src/svgBuilder/listbackup";
import { resetListSaveProblem } from "../src/svgBuilder/listsaved";
import { saveTemplates } from "../src/svgBuilder/templatestore";
import { dropDb } from "./helpers/idb";
import { settle, waitUntil } from "./helpers/quiet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const tpl = newTemplate(parseSheetConfig(DEFAULT_CONFIG), [], "2026-12-01T00:00:00.000Z", "tpl-plain");
const board = (id: string): FinalArtboard => ({ ...newArtboard(tpl, [], { now: "2026-12-01T00:00:00.000Z", id, placedIds: ["a"] }), name: `Sheet ${id}` });

let host: HTMLDivElement;
let ui: Root;
const q = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const rows = () => [...host.querySelectorAll('[data-testid^="builder-artboard-art-"]')].map((el) => (el as HTMLElement).dataset.testid!.replace("builder-artboard-", ""));
const click = async (id: string) => {
  await waitUntil(() => q(id) !== null, `element ${id}`);
  await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await settle(0);
};

beforeEach(async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 })));
  await listBackupsSettled();
  await dropDb();
  localStorage.clear();
  resetListSaveProblem();
  resetAppStore();
});

afterEach(() => {
  act(() => ui.unmount());
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("SVG builder start after a refused save", () => {
  it("the artboards registered while localStorage was full are listed after the restart", async () => {
    saveTemplates([tpl]);
    saveArtboards([board("art-1"), board("art-2")]);
    const real = safe.writeKeyChecked;
    const full = vi.spyOn(safe, "writeKeyChecked").mockImplementation((k: string, v: string) => (k.includes("artboards") ? "quota" : real(k, v)));
    saveArtboards([board("art-1"), board("art-2"), board("art-3")]); // "registered" — localStorage refuses it
    await listBackupsSettled();
    full.mockRestore();

    host = document.createElement("div"); // the restart
    document.body.appendChild(host);
    ui = createRoot(host);
    act(() => { ui.render(<Workbench />); });
    await click("tab-svg-builder");
    await click(`builder-template-check-${tpl.id}`);
    await waitUntil(() => rows().length === 3, "all three artboards are listed");
    expect(rows()).toEqual(["art-1", "art-2", "art-3"]);
    expect(q("builder-save-problem")).toBeNull();
  });
});
