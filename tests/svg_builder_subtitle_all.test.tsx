// @vitest-environment happy-dom
// svg_builder_subtitle_all.test.tsx — "Apply to all selected" beside the
// SUPPORTING TITLE header (2026-12-15, user: "let the user override the
// supporting title of all selected artboards… if it is remembered but not
// shown, also replace"). The field's text becomes the supporting title of every
// CHECKED artboard in view, as one undo step. An artboard whose sheet has no
// banner remembers the words too (they show once a banner does) and is counted
// apart; unchecked artboards are not touched.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Workbench from "../src/ui/Workbench";
import { resetAppStore } from "../src/state/appstore";
import { DEFAULT_CONFIG, parseSheetConfig } from "../src/lib/svgBuilder/config";
import { newArtboard, type FinalArtboard } from "../src/lib/svgBuilder/artboards";
import { newTemplate, type SheetTemplate } from "../src/lib/svgBuilder/templates";
import { BUILDER_ARTBOARDS_KEY, saveArtboards } from "../src/svgBuilder/artboardstore";
import { saveTemplates } from "../src/svgBuilder/templatestore";
import { clearUploadNamesInMemory } from "../src/upload/uploadnamestore";
import { settle, waitUntil } from "./helpers/quiet";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("../src/batch/store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/batch/store")>();
  return { ...actual, saveHandles: vi.fn(async () => undefined), loadHandles: vi.fn(async () => null) };
});

const NOW = "2026-12-01T00:00:00.000Z";
const side = newTemplate(parseSheetConfig({ ...DEFAULT_CONFIG, banner: { ...DEFAULT_CONFIG.banner, position: "left" } }), [], NOW, "tpl-side");
const plain = newTemplate(parseSheetConfig({ ...DEFAULT_CONFIG, banner: { ...DEFAULT_CONFIG.banner, position: "none" } }), [], NOW, "tpl-plain");
function board(tpl: SheetTemplate, id: string, subtitle: string): FinalArtboard {
  return { ...newArtboard(tpl, [], { now: NOW, id, placedIds: ["a"] }), name: `Sheet ${id}`, subtitle };
}

let host: HTMLDivElement;
let ui: Root;
const q = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => q(id)?.textContent ?? "";
const click = async (id: string) => {
  await waitUntil(() => q(id) !== null, `element ${id}`);
  await act(async () => { q(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await settle(0);
};
const type = async (id: string, value: string) => {
  const el = q(id) as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => { setter?.call(el, value); el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); });
  await settle(0);
};
const subtitles = () => (JSON.parse(localStorage.getItem(BUILDER_ARTBOARDS_KEY) ?? "[]") as FinalArtboard[]).map((a) => a.subtitle);
const apply = () => q("builder-subtitle-apply-all") as HTMLButtonElement;

beforeEach(async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 })));
  localStorage.clear();
  clearUploadNamesInMemory();
  resetAppStore();
  saveTemplates([side, plain]);
  saveArtboards([board(side, "art-1", "Old one"), board(side, "art-2", "Old two"), board(plain, "art-3", "Old three")]);
  host = document.createElement("div");
  document.body.appendChild(host);
  ui = createRoot(host);
  act(() => { ui.render(<Workbench />); });
  await click("tab-svg-builder");
  await click(`builder-template-check-${side.id}`);
  await click(`builder-template-check-${plain.id}`);
  await click(`builder-template-${side.id}`); // the stage shows a sheet with a banner: the field is there
  if (q("builder-subtitle") === null) await act(async () => { q("builder-section-banner")!.querySelector("button")!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  await waitUntil(() => q("builder-subtitle") !== null, "the Supporting title field");
});

afterEach(() => {
  act(() => ui.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("Supporting title → Apply to all selected", () => {
  it("sits in the field's header, counts the checked artboards and waits for some", async () => {
    const head = q("builder-subtitle")!.closest(".bld-field")!.querySelector(".svg-field-label")!;
    expect(head.contains(apply())).toBe(true);
    expect(apply().disabled).toBe(true);
    expect(apply().textContent).toMatch(/Apply to all selected \(0\)/);
    await click("builder-artboards-check-all");
    expect(apply().disabled).toBe(false);
    expect(apply().textContent).toMatch(/\(3\)/);
  });

  it("writes the field's text into every checked artboard — also one with no banner — and one Undo brings the old words back", async () => {
    await click("builder-artboards-check-all");
    await type("builder-subtitle", "Line icon set");
    await click("builder-subtitle-apply-all");
    await waitUntil(() => subtitles().every((s) => s === "Line icon set"), "all three carry the new words");
    expect(text("builder-toast")).toMatch(/Supporting title set on 3 artboards/);
    expect(text("builder-toast")).toMatch(/1 without a banner/);
    await click("builder-undo");
    await waitUntil(() => JSON.stringify(subtitles()) === JSON.stringify(["Old one", "Old two", "Old three"]), "one Undo restores them");
  });

  it("leaves unchecked artboards alone, and says so when nothing would change", async () => {
    await click("builder-artboard-check-art-2");
    await type("builder-subtitle", "Only this one");
    await click("builder-subtitle-apply-all");
    await waitUntil(() => subtitles()[1] === "Only this one", "the checked one changed");
    expect(subtitles()).toEqual(["Old one", "Only this one", "Old three"]);
    expect(text("builder-toast")).toMatch(/set on 1 artboard\b/);
    await click("builder-subtitle-apply-all");
    expect(text("builder-toast")).toMatch(/already/);
    expect(subtitles()).toEqual(["Old one", "Only this one", "Old three"]);
  });
});
