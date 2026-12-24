// svg_version_grid.test.tsx — the SVG versions as preview tiles (2026-12-24,
// user: "select versions for SVG same as it works for AI sources, with previews
// and quick selecting, but still let user click and edit the icon as before").
// The same tiles, popover and keys as the AI-source grid; the chosen SVG's big
// tile stays the live preview: double-click opens the edit mode, Paste and 🗑
// stay in its corner, and its label is the version's button. The Variants list
// switches both sides back to one preview with chips (svg_version_chips).
import { readFileSync } from "node:fs";
import { act } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { parsePairMeta, serializePairMeta, type PairMeta } from "../src/lib/pairmeta";
import { closeSvgEditor, getSvgEditorId } from "../src/svg/pathedit/editmodalstore";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { pairFile } from "./helpers/pairfile";
import { svgVersion } from "./helpers/svgpair";
import { FOG, click, installSvgPanelHooks, mount, q, settle, text } from "./helpers/svgpanel";

installSvgPanelHooks();
beforeEach(() => closeSvgEditor());

const doc = (fill: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M2 2h20v20H2z" fill="${fill}"/></svg>`;
const DOCS: Record<number, string> = { 1: doc("#c22f2f"), 2: doc("#2f6dc2"), 4: doc("#2fc26d") };
const nameOf = (n: number) => (n === 1 ? "fog_AI.svg" : `fog_AI_v${n}.svg`);

/** fog with these valid versions and a failed v3. */
function makeRoot(valid: number[] = [1, 2, 4]): FakeDir {
  const root = new FakeDir("split_root");
  const arch = new FakeDir("architecture");
  arch.children.set("fog.png", new FakeFile("fog.png", 12, 3000, "a"));
  arch.children.set("fog_AI.png", new FakeFile("fog_AI.png", 20, 3100, "b"));
  for (const n of valid) arch.children.set(nameOf(n), new FakeFile(nameOf(n), 10, 3200, DOCS[n]));
  const versions = [...valid.map((n) => svgVersion(`architecture/${nameOf(n)}`, { version: n })),
    svgVersion("", { version: 3, status: "failed", valid: false, error: "invalid SVG: unbalanced" })].sort((a, b) => a.version - b.version);
  const sidecar = serializePairMeta(pairFile("architecture", "fog_AI.png", { decision: "approved", versions }));
  arch.children.set("fog_AI.svg.json", new FakeFile("fog_AI.svg.json", sidecar.length, 3200, sidecar));
  root.children.set("architecture", arch);
  const recs = [{ pair_id: FOG, source: "architecture/fog.png", ai_result: "architecture/fog_AI.png", decision: "approved", reviewed_at: "2026-10-01T09:00:00.000Z" }];
  root.children.set("review-decisions.json", new FakeFile("review-decisions.json", 10, 10, JSON.stringify({ records: recs })));
  return root;
}

function sidecar(root: FakeDir): PairMeta {
  const parsed = parsePairMeta(((root.children.get("architecture") as FakeDir).children.get("fog_AI.svg.json") as FakeFile).text);
  if (!parsed.ok) throw new Error("the pair file no longer parses");
  return parsed.meta;
}

const grid = () => q(`[data-testid=svg-ver-grid-${FOG}]`);
const chip = (n: number) => q(`[data-testid=svg-ver-grid-${FOG}] [data-testid=svg-ver-chip-${FOG}-${n}]`);
const chipIds = () => [...(grid()?.querySelectorAll("[data-testid^=svg-ver-chip-]") ?? [])].map((c) => Number(c.getAttribute("data-testid")!.split("-").pop()));
const popover = () => document.body.querySelector(`[data-testid=svg-ver-popover-${FOG}]`);
const drawn = (el: Element | null | undefined) => [...(el?.querySelectorAll("*") ?? [])].map((n) => n.shadowRoot?.innerHTML ?? "").join("");
const preview = () => q(`[data-testid=svg-prev-${FOG}]`)!;
const fire = async (el: EventTarget, ev: Event) => { await act(async () => { el.dispatchEvent(ev); }); };
const over = (el: Element) => fire(el, new MouseEvent("mouseover", { bubbles: true }));
const key = (k: string) => fire(window, new KeyboardEvent("keydown", { key: k, bubbles: true }));

async function open(root = makeRoot()): Promise<FakeDir> {
  await mount(root);
  await settle();
  await settle();
  return root;
}

describe("SVG versions as preview tiles", () => {
  it("shows every usable version drawn, the shown one big and first; no chips under the preview", async () => {
    await open();
    expect(q(`[data-testid=svg-prev-frame-${FOG}]`)!.contains(grid())).toBe(true);
    expect(chipIds()).toEqual([4, 1, 2]); // the failed v3 has nothing to show
    expect(chip(4)!.getAttribute("data-active")).toBe("true");
    expect(chip(1)!.getAttribute("data-active")).toBe("false");
    expect(drawn(chip(1))).toContain("#c22f2f");
    expect(drawn(chip(2))).toContain("#2f6dc2");
    expect(preview().getAttribute("data-version")).toBe("4");
    expect(preview().closest(".variant-tile")!.className).toContain("big");
    expect(q(`[data-testid=svg-ver-bar-${FOG}]`)).toBeNull();
    expect(q(`[data-testid=svg-edit-btn-${FOG}]`)).not.toBeNull();
  });

  it("one click on a tile shows that version: preview, tag and pair file follow, nothing is approved", async () => {
    const root = await open();
    await click(chip(1)!);
    await settle();
    expect(sidecar(root)).toMatchObject({ preferred: 1, review: "pending" });
    expect(chipIds()).toEqual([1, 2, 4]);
    expect(preview().getAttribute("data-version")).toBe("1");
    expect(preview().shadowRoot?.innerHTML).toContain("#c22f2f");
    expect(text(`[data-testid=svg-prev-frame-${FOG}]`)).toContain("SVG v1");
    expect((q(`[data-testid=svg-check-${FOG}]`) as HTMLInputElement).checked).toBe(false);
  });

  it("the second click of a double-click never picks the tile that moved under the pointer", async () => {
    const root = await open();
    await fire(chip(1)!, new MouseEvent("click", { bubbles: true, detail: 1 }));
    await settle();
    await fire(chip(4)!, new MouseEvent("click", { bubbles: true, detail: 2 }));
    await settle();
    expect(sidecar(root).preferred).toBe(1);
    expect(getSvgEditorId()).toBeNull();
  });

  it("the big one is edited as before: a double-click opens the edit mode and lets the grid's keys go", async () => {
    await open();
    grid()!.focus();
    await fire(preview(), new MouseEvent("dblclick", { bubbles: true }));
    expect(getSvgEditorId()).toBe(FOG);
    expect(document.activeElement).not.toBe(grid());
    await key("ArrowRight");
    expect(popover()).toBeNull(); // the arrows belong to the editor now
  });

  it("a click on the big preview picks nothing; its label pins the shown version", async () => {
    const root = await open();
    await click(preview());
    await settle();
    expect(sidecar(root).preferred).toBeNull();
    await click(chip(4)!);
    await settle();
    expect(sidecar(root)).toMatchObject({ preferred: 4, review: "pending" });
  });

  it("hover opens the large preview of a small tile only; ← → step it, Enter picks", async () => {
    const root = await open();
    await over(chip(1)!);
    expect(popover()?.textContent).toContain("v1");
    expect(drawn(popover())).toContain("#c22f2f");
    await key("ArrowRight");
    expect(popover()?.textContent).toContain("v2");
    await over(preview());
    expect(popover()).toBeNull(); // nothing covers the one being worked on
    await over(chip(2)!);
    await key("Enter");
    await settle();
    expect(sidecar(root).preferred).toBe(2);
  });

  it("🗑 and Paste stay in the corner and act on the shown version", async () => {
    const root = await open();
    const frame = q(`[data-testid=svg-prev-frame-${FOG}]`)!;
    expect(frame.contains(q(`[data-testid=svg-paste-svg-${FOG}]`))).toBe(true);
    await click(q(`[data-testid=svg-ver-trash-${FOG}]`)!);
    await settle();
    expect(sidecar(root).versions.map((v) => v.version)).toEqual([1, 2, 3]);
    expect(chipIds()).toEqual([2, 1]);
  });

  it("the tiles and the popover sit on the chosen preview background", async () => {
    await open();
    await click(q("[data-testid=svg-bg-black]")!);
    await settle();
    expect(q(`[data-testid=svg-prev-frame-${FOG}]`)!.getAttribute("data-bg")).toBe("#000000");
    const tiles = [...grid()!.querySelectorAll<HTMLElement>(".variant-tile")];
    expect(tiles.map((t) => t.style.background)).toEqual(["#000000", "#000000", "#000000"]);
    await over(chip(1)!);
    expect((popover() as HTMLElement).style.background).toBe("#000000");
  });

  it("at a small zoom the small tiles give the picture their whole room: the label waits for a hover", async () => {
    await open();
    const small = [...grid()!.querySelectorAll<HTMLElement>(".variant-tile:not(.big)")];
    expect(small.map((t) => [parseInt(t.style.width, 10) < 48, t.classList.contains("tiny")])).toEqual([[true, true], [true, true]]);
    expect(grid()!.querySelector(".variant-tile.big")!.classList.contains("tiny")).toBe(false);
    expect(readFileSync("src/index.css", "utf8")).toMatch(/\.variant-tile\.tiny:not\(:hover, :focus-visible\) \.variant-tile-label \{ display: none; \}/);
  });

  it("one usable version has nothing to choose from: the single preview and its chip, as before", async () => {
    await open(makeRoot([1]));
    expect(grid()).toBeNull();
    expect(q(`[data-testid=svg-ver-chip-${FOG}-1]`)).not.toBeNull();
    expect(preview().getAttribute("data-version")).toBe("1");
    await fire(preview(), new MouseEvent("dblclick", { bubbles: true }));
    expect(getSvgEditorId()).toBe(FOG);
  });

  it("the Variants list switches the SVG side too", async () => {
    await open();
    const select = q("[data-testid=variant-view-select]") as HTMLSelectElement;
    await act(async () => { select.value = "chips"; select.dispatchEvent(new Event("change", { bubbles: true })); });
    await settle();
    expect(grid()).toBeNull();
    expect(q(`[data-testid=svg-ver-bar-${FOG}] [data-testid=svg-ver-chip-${FOG}-2]`)).not.toBeNull();
  });
});
