// @vitest-environment happy-dom
// file_load_progress.test.tsx — RULE 28 (2026-12-15, user: "never read anything
// from file directories — more than one file — and not have a progress bar for
// that"). The one reporter (lib/fileload) and the SVG builder reads that were
// silent before it:
//  - the scan says which files it reads and how many ("… · 4 of 6");
//  - the Register walk of `_artboard_sheets` counts its artboard folders;
//  - the icons read for the artboard pictures show a counted bar;
//  - the builder's busy text is a bar at the top of the app, like every tab's.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { activities } from "../src/lib/activity";
import { beginFileLoad, countedLabel, loadLabel, withFileLoad, type FileLoad } from "../src/lib/fileload";
import { serializePairMeta } from "../src/lib/pairmeta";
import { findSheetFolders } from "../src/svgBuilder/actions/register";
import { discoverBuilderAssets } from "../src/svgBuilder/discovery";
import type { BuilderModel } from "../src/svgBuilder/model";
import type { AssetRepository } from "../src/svgBuilder/repository";
import { useLoadSvgTexts } from "../src/svgBuilder/useLoadSvgTexts";
import { useBusyActivity } from "../src/ui/useBusyActivity";
import ActivityBars from "../src/ui/ActivityBars";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { pairFile } from "./helpers/pairfile";
import { svgVersion } from "./helpers/svgpair";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const labels = () => activities.list().map((a) => a.label);
beforeEach(() => activities.clear());
afterEach(() => { vi.useRealTimers(); activities.clear(); });

describe("lib/fileload — the one reporter", () => {
  it("words carry the counts the bar reads; no total yet is an open-ended wait", () => {
    expect(loadLabel("Reading artboard folders", 12, 611)).toBe("Reading artboard folders · 12 of 611");
    expect(loadLabel("Reading artboard folders", 0, 0)).toBe("Reading artboard folders…");
  });

  it("opens a bar, follows a growing total, always shows the last file, and closes on end", () => {
    const load = beginFileLoad("builder", "Reading artboard folders");
    expect(labels()).toEqual(["Reading artboard folders…"]);
    load.expect(2);
    load.settle();
    load.settle();
    expect(labels()).toEqual(["Reading artboard folders · 2 of 2"]);
    expect(activities.list()[0]).toMatchObject({ source: "builder", done: 2, total: 2 });
    load.end();
    load.end();
    expect(labels()).toEqual([]);
  });

  it("a read that is over at once never flashes a bar; a longer one shows after the delay", () => {
    vi.useFakeTimers();
    const quick = beginFileLoad("builder", "Loading icons", { total: 3, delayMs: 250 });
    quick.settle(3);
    quick.end();
    vi.advanceTimersByTime(300);
    expect(labels()).toEqual([]);
    const slow = beginFileLoad("builder", "Loading icons", { total: 3, delayMs: 250 });
    slow.settle();
    vi.advanceTimersByTime(250);
    expect(labels()).toEqual(["Loading icons · 1 of 3"]);
    slow.end();
  });

  it("withFileLoad ends the bar when the read throws", async () => {
    await expect(withFileLoad(beginFileLoad("builder", "Reading", { total: 2 }), async () => { throw new Error("disk"); })).rejects.toThrow("disk");
    expect(labels()).toEqual([]);
  });

  it("countedLabel gives busy text the same words, ending on the last file", () => {
    const said: string[] = [];
    const tick = countedLabel("Reading icon details", 3, (t) => said.push(t));
    tick(); tick(); tick();
    expect(said[0]).toBe("Reading icon details · 1 of 3");
    expect(said.at(-1)).toBe("Reading icon details · 3 of 3");
  });
});

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M2 2h20v20H2z"/></svg>';
function dirAt(root: FakeDir, path: string): FakeDir {
  return path.split("/").reduce((d, part) => {
    if (!d.children.has(part)) d.children.set(part, new FakeDir(part));
    return d.children.get(part) as FakeDir;
  }, root);
}
const put = (root: FakeDir, path: string, text: string) => {
  const cut = path.lastIndexOf("/");
  dirAt(root, path.slice(0, cut)).children.set(path.slice(cut + 1), new FakeFile(path.slice(cut + 1), text.length, 1, text));
};

describe("SVG builder scan — counted phases", () => {
  it("says what it reads and how many, through to the last icon", async () => {
    const root = new FakeDir("icons");
    for (const stem of ["apple", "bread", "cake"]) {
      const meta = serializePairMeta(pairFile("ui", `${stem}_AI.png`, { versions: [svgVersion(`ui/${stem}_AI.svg`, { version: 1, review: "approved" })] }));
      put(root, `ui/${stem}_AI.png`, "ai");
      put(root, `ui/${stem}_AI.svg`, SVG);
      put(root, `ui/${stem}_AI.svg.json`, meta);
    }
    const said: string[] = [];
    const found = await discoverBuilderAssets(root, (text) => said.push(text));
    expect(found.assets).toHaveLength(3);
    expect(said[0]).toMatch(/^Scanning folders for approved SVGs/);
    expect(said).toContain("Reading icon details · 3 of 3");
    expect(said.at(-1)).toBe("Reading icon index and usage · 6 of 6");
  });
});

describe("Register — the walk of _artboard_sheets is counted", () => {
  it("expects every artboard folder it finds and settles each one", async () => {
    const root = new FakeDir("Picked");
    const T = "_artboard_sheets/plain_sheet";
    put(root, `${T}/template.json`, "{}");
    put(root, `${T}/artboard_01/sheet.json`, "{}");
    put(root, `${T}/artboard_02/sheet.json`, "{}");
    put(root, `${T}/artboard_03/metadata.json`, "{}");
    const seen = { expected: 0, settled: 0 };
    const load: FileLoad = { expect: (n) => { seen.expected += n; }, settle: (n = 1) => { seen.settled += n; }, end: () => undefined };
    const found = await findSheetFolders(root, load);
    expect(found[0].artboards).toHaveLength(3);
    expect(seen).toEqual({ expected: 3, settled: 3 });
  });
});

describe("in the app", () => {
  let host: HTMLDivElement;
  let ui: Root;
  beforeEach(() => { host = document.createElement("div"); document.body.append(host); ui = createRoot(host); });
  afterEach(() => { act(() => ui.unmount()); host.remove(); });

  it("the icons read for the artboard pictures show a counted bar until the last one is in", async () => {
    vi.useFakeTimers();
    const gates = new Map<string, (text: string) => void>();
    const repository = { readSvg: (id: string) => new Promise<string | null>((done) => gates.set(id, done)) } as unknown as AssetRepository;
    const patch = vi.fn<(value: Partial<BuilderModel>) => void>();
    const ids = ["a", "b", "c"];
    const texts = {};
    function Loader() { useLoadSvgTexts(repository, ids, texts, patch); return null; }
    await act(async () => { ui.render(<Loader />); });
    expect(labels()).toEqual([]); // not yet: a quick read shows nothing
    await act(async () => { gates.get("a")!(SVG); await Promise.resolve(); vi.advanceTimersByTime(300); });
    expect(labels()).toEqual(["Loading icons for the previews · 1 of 3"]);
    await act(async () => { gates.get("b")!(SVG); gates.get("c")!(SVG); for (let i = 0; i < 5; i += 1) await Promise.resolve(); });
    expect(labels()).toEqual([]);
    expect(patch).toHaveBeenCalledWith({ svgTexts: { a: SVG, b: SVG, c: SVG } });
  });

  it("the builder's busy text is a bar named SVG builder", async () => {
    function Busy() { useBusyActivity("builder", "Reading icon details · 2 of 8"); return <ActivityBars />; }
    await act(async () => { ui.render(<Busy />); });
    expect(host.querySelector('[data-testid="activity-builder-progress-title"]')?.textContent).toContain("Reading icon details · 2 of 8");
    expect(host.querySelector('[data-testid="activity-builder-progress-file"]')?.textContent).toBe("SVG builder");
  });

  it("the builder panel mirrors its busy text, leaving the export job to its own bar", async () => {
    const { builderBusySkip } = await import("../src/svgBuilder/SvgBuilderPanel");
    expect(builderBusySkip("Exporting artboards (0/4 · 4 left)…")).toBe(true);
    expect(builderBusySkip("Scanning folders for approved SVGs…")).toBe(false);
    const source = (await import("node:fs")).readFileSync("src/svgBuilder/SvgBuilderPanel.tsx", "utf8");
    expect(source).toMatch(/useBusyActivity\("builder", b\.busy, builderBusySkip\)/);
  });
});
