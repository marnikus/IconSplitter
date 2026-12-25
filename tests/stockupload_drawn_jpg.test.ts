// @vitest-environment happy-dom
// The JPG a stock wants and the folder does not have (2026-12-25, user: "if EPS exists already or SVG, then you are
// able to create this JPG or PNG if it needs for upload with metadata in, then upload it with this raster, then delete
// it"): drawn from the package's SVG for the upload, with its metadata, kept nowhere. An artboard's export folder has an
// SVG, an EPS and a PNG, never a JPG. The canvas is the only stand-in here.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { missingFormats } from "../src/lib/stockupload/filegate";
import { buildStockUploadPlan } from "../src/lib/stockupload/plan";
import { GETTY_IMAGES_PRESET, GETTY_WEB_PRESET, SHUTTERSTOCK_PRESET } from "../src/lib/stockupload/presets";
import { RF123_FORMATS, RF123_PRESET } from "../src/lib/stockupload/rf123";
import type { ExportedItem, StockFtpPreset } from "../src/lib/stockupload/types";
import { readJpegDimensions, readXmpMetadata } from "../src/lib/upload/jpeg";
import type { RasterDeps, RasterTarget } from "../src/lib/upload/raster";
import { resetStockHistory } from "../src/stockupload/historystore";
import { executeStockUploadBatch } from "../src/stockupload/runupload";
import { getRowBadgeState, resetRowBadges, setRowBadgeState } from "../src/upload/rowbadgestore";
import { badgesOn, folderOf, packages, withSvg } from "./helpers/factoryitems";
import { FakeFile, type FakeDir } from "./helpers/fakefs";
import { minimalJpeg } from "./helpers/minijpeg";

const drawn: Array<{ svg: string; target: RasterTarget }> = [];
let canvas: "ok" | "broken" = "ok";
vi.mock("../src/lib/upload/raster", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/lib/upload/raster")>();
  const deps = (target: RasterTarget): RasterDeps => ({
    render: async (svg) => { if (canvas === "broken") throw new Error("no canvas"); drawn.push({ svg, target }); return {} as HTMLCanvasElement; },
    encode: async () => minimalJpeg(target.width, target.height),
  });
  return { ...real, rasterizeJpeg: (svg: string, target: RasterTarget) => real.rasterizeJpeg(svg, target, deps(target)) };
});

const SHEETS = withSvg(packages("garden", 2, { jpg: false, sheet: true }));
const png = (items: ExportedItem[]): ExportedItem[] =>
  items.map((i) => ({ ...i, files: { ...i.files, raster: { relPath: `${i.exportDir}/${i.stem}.png`, fileName: `${i.stem}.png`, bytes: 100, mtime: 1, ext: "png" as const } } }));
const planOf = (items: ExportedItem[], target: StockFtpPreset = RF123_PRESET, combine = false) => buildStockUploadPlan({
  items, checkedIds: items.map((i) => i.id), presets: [target], checkedTargets: [target.id], formats: RF123_FORMATS,
  targetOptions: { [target.id]: { formats: RF123_FORMATS, combineTitleDescription: combine } },
});
const dirOf = (root: FakeDir, path: string) => path.split("/").slice(0, -1).reduce((dir, name) => dir.children.get(name) as FakeDir, root);
const EPS = "%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 100 100\n%%EndComments\n0 0 moveto 10 10 lineto stroke\n%%EOF\n";
const namesIn = (dir: FakeDir): string[] => [...dir.children].flatMap(([name, child]) => ("children" in child ? namesIn(child).map((n) => `${name}/${n}`) : [name]));

describe("the plan", () => {
  it("counts the JPG as there when there is an SVG to draw it from, and says so", () => {
    const plan = planOf(SHEETS);
    expect(plan.preflightErrors).toEqual([]);
    expect(plan.skippedMissing).toEqual([]);
    expect(plan.tasks.slice(0, 2)).toMatchObject([
      { format: "raster", fileName: "Nice_garden-0.jpg", relPath: null, drawnFrom: "_artboard_sheets/garden-0/export/Nice_garden-0.svg" },
      { format: "eps", fileName: "Nice_garden-0.eps", relPath: "_artboard_sheets/garden-0/export/Nice_garden-0.eps" },
    ]);
    expect(plan.tasks[1].drawnFrom).toBeUndefined();
  });

  it("draws one instead of a PNG where the stock takes no PNG; a JPG that is there is sent as it is", () => {
    expect(planOf(png(SHEETS)).tasks[0]).toMatchObject({ fileName: "Nice_garden-0.jpg", relPath: null });
    expect(planOf(png(SHEETS), SHUTTERSTOCK_PRESET).tasks[0]).toMatchObject({ fileName: "Nice_garden-0.png" });
    expect(planOf(withSvg(packages("icon", 1))).tasks[0]).toMatchObject({ fileName: "Nice_icon-0.jpg", relPath: "icons/icon-0/export/Nice_icon-0.jpg" });
  });

  it("still leaves out what has no SVG either, and an icon without its EPS", () => {
    expect(missingFormats(packages("a", 1, { jpg: false })[0], RF123_FORMATS, RF123_PRESET)).toEqual(["raster"]);
    expect(missingFormats(withSvg(packages("a", 1, { jpg: false, eps: false }))[0], RF123_FORMATS, RF123_PRESET)).toEqual(["eps"]);
  });
});

describe("sending", () => {
  beforeEach(() => {
    localStorage.clear(); drawn.length = 0; canvas = "ok";
    resetStockHistory(); resetRowBadges(); setRowBadgeState(badgesOn({}));
  });

  async function send(target: StockFtpPreset = RF123_PRESET, combine = false) {
    const root = folderOf(SHEETS);
    for (const { files } of SHEETS) dirOf(root, files.eps!.relPath).children.set(files.eps!.fileName, new FakeFile(files.eps!.fileName, EPS.length, 1, EPS));
    const before = namesIn(root), sent: Array<{ name: string; bytes: Uint8Array }> = [], told: string[] = [];
    const out = await executeStockUploadBatch(planOf(SHEETS, target, combine), {
      root: root as never, bridgeUrl: "http://127.0.0.1:1", signal: new AbortController().signal,
      loadCreds: async () => ({ username: "u", password: "p", apiKey: "test-only" }) as never, closeSessionFn: async () => undefined,
      onTaskResult: (task, res) => { told.push(`${task.fileName}: ${res.ok ? "ok" : res.reason}`); },
      uploadFn: async (input) => {
        sent.push({ name: input.fileName, bytes: input.bytes });
        if (input.pairedFile) sent.push({ name: input.pairedFile.fileName, bytes: input.pairedFile.bytes });
        return { ok: true, bytes: 1 };
      },
      gettyWebUploadFn: async (input) => {
        for (const f of input.icons.flatMap((i) => i.files)) sent.push({ name: f.name, bytes: f.bytes });
        return { ok: true, batchId: "b", accepted: input.icons.flatMap((i) => i.files.map((f) => f.name)), completed: false, completion: null, metadata: [] };
      },
      finishGettyWebFn: async () => ({ ok: true, batchId: "b", accepted: [], completed: true, completion: null, metadata: [] }),
      closeGettyWebFn: async () => undefined,
    });
    return { sent, told, out, before, after: namesIn(root) };
  }

  it("sends the drawn JPG in the artboard's size with its metadata, beside the EPS, and leaves the folder as it was", async () => {
    const { sent, out, before, after } = await send();
    expect(sent.map((f) => f.name)).toEqual(["Nice_garden-0.jpg", "Nice_garden-0.eps", "Nice_garden-1.jpg", "Nice_garden-1.eps"]);
    expect(readJpegDimensions(sent[0].bytes)).toMatchObject({ width: 5811, height: 2752 });
    expect(readXmpMetadata(sent[0].bytes)).toMatchObject({ title: "Title garden-0", description: "A picture.", tags: ["a", "b", "c", "d", "e"] });
    expect(drawn[0]).toMatchObject({ target: { background: "#ffffff", quality: 1 } });
    expect(out).toMatchObject({ uploadedFiles: 4, failedFiles: 0 });
    expect(after).toEqual(before); // nothing was written, so there is nothing to delete
    expect(getRowBadgeState().assigned["garden-0"]).toEqual(["123rf"]);
  });

  it.each([["the ESP API", GETTY_IMAGES_PRESET], ["the website", GETTY_WEB_PRESET]])("Getty Images gets it the same way through %s", async (_way, target) => {
    const { sent, out } = await send(target);
    const jpg = sent.find((f) => f.name === "Nice_garden-0.jpg");
    expect(readXmpMetadata(jpg!.bytes)?.title).toBe("Title garden-0");
    expect(sent).toHaveLength(4);
    expect(out).toMatchObject({ uploadedFiles: 4, failedFiles: 0 });
  });

  it("title + description goes into the drawn one too", async () => {
    const { sent, told } = await send(RF123_PRESET, true);
    expect(told[0]).toBe("Nice_garden-0.jpg: ok");
    expect(readXmpMetadata(sent[0].bytes)?.title).toBe("Title garden-0. A picture.");
  });

  it("keeps the whole icon here when the JPG cannot be drawn, and says so", async () => {
    canvas = "broken";
    const { sent, told } = await send();
    expect(sent).toEqual([]);
    expect(told[0]).toBe("Nice_garden-0.jpg: Nice_garden-0.jpg could not be made from its SVG");
  });
});

it("an SVG without a size of its own gives the size of its viewBox", async () => {
  const { withDrawnPicture } = await import("../src/library/sheetpicture");
  const [item] = SHEETS, record = item.record;
  expect(withDrawnPicture(record, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4000.4 2000.6"></svg>', "a").jpeg).toMatchObject({ width: 4000, height: 2000 });
  expect(withDrawnPicture(record, "<svg></svg>", "a")).toBe(record);
});
