// svg_style_disk_list.test.tsx — Generate SVG's style list comes from the
// folders (2026-11-30, user rule: "no manual hardcoding of style connections").
// Every style pair file on disk (`_<style>/<stem>.svg.json`, id `<row>~<style>`)
// puts its style in the picker on each scan — a new browser, cleared site data
// or another machine needs no "Register styles" again. A style whose pair files
// are gone leaves the list. Register styles still makes those pair files from
// a style folder's images.
// first: this helper installs the in-memory folder store before any app module binds the real one
import { FOG, click, installSvgPanelHooks, mount, q, settle, unmountPanel } from "./helpers/svgpanel";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { styleRowId } from "../src/lib/svgstyles";
import { resetStylePrefs, STYLES_KEY, stylePrefs } from "../src/svg/styles";
import { stylesOnDisk } from "../src/svg/diskstyles";
import { pairFile } from "./helpers/pairfile";
import { FakeDir, FakeFile } from "./helpers/fakefs";

installSvgPanelHooks();
beforeEach(() => {
  localStorage.removeItem(STYLES_KEY);
  resetStylePrefs();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 })));
});

const STYLE = "bold_geometric";
const SID = styleRowId(FOG, STYLE);
const png = (name: string, seed: string) => new FakeFile(name, 20, 3100, seed);

function makeRoot(): FakeDir {
  const root = new FakeDir("split_root");
  const arch = new FakeDir("architecture");
  arch.children.set("fog.png", new FakeFile("fog.png", 12, 3000, "a"));
  arch.children.set("fog_AI.png", new FakeFile("fog_AI.png", 20, 3100, "b"));
  const style = new FakeDir(`_${STYLE}`);
  style.children.set(`fog_AI_${STYLE}.png`, png(`fog_AI_${STYLE}.png`, "s"));
  style.children.set(`fog_AI_${STYLE}_01.png`, png(`fog_AI_${STYLE}_01.png`, "s1"));
  arch.children.set(`_${STYLE}`, style);
  root.children.set("architecture", arch);
  const recs = [{ pair_id: FOG, source: "architecture/fog.png", ai_result: "architecture/fog_AI.png", decision: "approved", reviewed_at: "2026-10-01T09:00:00.000Z" }];
  root.children.set("review-decisions.json", new FakeFile("review-decisions.json", 10, 10, JSON.stringify({ records: recs })));
  return root;
}

/** A fresh browser: nothing remembered about styles. */
function forgetStyles(): void {
  localStorage.removeItem(STYLES_KEY);
  resetStylePrefs();
}

describe("the style list is read from the folders", () => {
  it("a new browser lists the style its pair files name — no Register styles needed", async () => {
    const root = makeRoot();
    await mount(root);
    await settle();
    await click(q(`[data-testid=svg-check-${FOG}]`)!);
    await click(q("[data-testid=svg-register-styles]")!);
    await settle(); await settle();
    await unmountPanel();
    forgetStyles();
    expect(stylePrefs().styles).toEqual([]);
    await mount(root);
    await settle(); await settle();
    expect(stylePrefs().styles).toEqual([STYLE]);
    await click(q("[data-testid=svg-style-select]")!);
    await click(q(`[data-testid=svg-style-opt-${STYLE}]`)!);
    await settle(); await settle();
    expect(q(`[data-testid="svg-row-${SID}"]`)).not.toBeNull();
  });
});

describe("stylesOnDisk", () => {
  it("every style a pair file id names, once, by name; base pairs name none", () => {
    const metas = new Map([
      ["a", pairFile("x", "a_AI.png")],
      ["a~bold_geometric", { ...pairFile("x/_bold_geometric", "a_AI_bold_geometric.png"), id: "a~bold_geometric" }],
      ["b~colored_wiggle", { ...pairFile("y/_colored_wiggle", "b_AI_colored_wiggle.png"), id: "b~colored_wiggle" }],
      ["b~bold_geometric", { ...pairFile("y/_bold_geometric", "b_AI_bold_geometric.png"), id: "b~bold_geometric" }],
      ["c~bad name!", { ...pairFile("z", "c_AI.png"), id: "c~bad name!" }],
    ]);
    expect(stylesOnDisk(metas)).toEqual(["bold_geometric", "colored_wiggle"]);
  });
});
