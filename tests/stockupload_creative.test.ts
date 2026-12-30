// @vitest-environment happy-dom
// Creative Market in the upload (2026-12-26, user: "one work/artboard per upload … add all information from metadata …
// based on my file"): what a product says, the ZIP and preview it gets, one robot run for all of them, and the outcome on
// every row. The helper is a stand-in here; the robot itself is proven in creativeweb_*.test.ts.

import JSZip from "jszip";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { collectCreativeWarnings, CREATIVE_DEFAULTS, CREATIVE_ID, CREATIVE_OPTIONS, CREATIVE_PRESET, creativeFormOf, creativeMadeOf, creativeProductOf, creativeSettingsOf, cutAtWord } from "../src/lib/stockupload/creativemarket";
import { isLineStroke } from "../src/lib/stockupload/itemstyle";
import { buildStockUploadPlan } from "../src/lib/stockupload/plan";
import { DEFAULT_STOCK_STATE, parseStockPresetState } from "../src/lib/stockupload/presets";
import type { ExportedItem, StockFormatFlags } from "../src/lib/stockupload/types";
import { BASE_STYLE } from "../src/lib/svgBuilder/iconstyles";
import type { RasterDeps, RasterTarget } from "../src/lib/upload/raster";
import { adobeSlot, resetAdobeRun, resumeAdobeRun } from "../src/stockupload/adoberun";
import type { UploadBatchSummary, UploadProgressStep } from "../src/stockupload/batchtypes";
import { framedPair } from "../src/stockupload/creativepreview";
import { creativeRefusal, CREATIVE_SETTINGS_KEY, loadCreativeSettings, saveCreativeSettings } from "../src/stockupload/creativesettings";
import { getStockHistory, resetStockHistory } from "../src/stockupload/historystore";
import { executeStockUploadBatch } from "../src/stockupload/runupload";
import { getRowBadgeState, resetRowBadges, setRowBadgeState } from "../src/upload/rowbadgestore";
import { badgesOn, folderOf, packages, withSvg } from "./helpers/factoryitems";
import { minimalJpeg } from "./helpers/minijpeg";

const drawn: Array<{ svg: string; target: RasterTarget }> = [];
vi.mock("../src/lib/upload/raster", async (importOriginal) => {
  const real = await importOriginal<typeof import("../src/lib/upload/raster")>();
  const deps = (target: RasterTarget): RasterDeps => ({ render: async (svg) => { drawn.push({ svg, target }); return {} as HTMLCanvasElement; }, encode: async () => minimalJpeg(target.width, target.height) });
  return { ...real, rasterizeJpeg: (svg: string, target: RasterTarget) => real.rasterizeJpeg(svg, target, deps(target)) };
});

const SHEETS = withSvg(packages("garden", 3, { jpg: false, sheet: true }));
const ALL = CREATIVE_OPTIONS[CREATIVE_ID].formats;
const planOf = (items: ExportedItem[], formats: StockFormatFlags = ALL) => buildStockUploadPlan({
  items, checkedIds: items.map((i) => i.id), presets: [CREATIVE_PRESET], checkedTargets: [CREATIVE_ID], formats, targetOptions: { [CREATIVE_ID]: { formats, combineTitleDescription: false } },
});

/** The helper's answers; `made(id, k)` = what became of a product, null = the run did not get to it. */
interface Helper { files: Array<{ name: string; bytes: Uint8Array }>; starts: any[]; cancels: number; looks: number }
type Made = { state: string; note?: string } | null;
function helper(made: (id: string, k: number) => Made, end: object = { ok: true }, onLook: (h: Helper) => object | null = () => null): Helper {
  const h: Helper = { files: [], starts: [], cancels: 0, looks: 0 };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const at = new URL(url), json = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (at.pathname === "/creative-web/file") {
      h.files.push({ name: at.searchParams.get("name")!, bytes: new Uint8Array(await (init!.body as Blob).arrayBuffer()) });
      return json({ ok: true, file: `f${h.files.length}` });
    }
    if (at.pathname === "/creative-web/start") { h.starts.push(JSON.parse(init!.body as string)); return json({ ok: true, runId: "r1" }); }
    if (at.pathname === "/creative-web/cancel") { h.cancels += 1; return json({ ok: true, cancelled: true }); }
    h.looks += 1;
    const progress = onLook(h);
    if (progress !== null) return json({ run: { runId: "r1", job: "creative", state: "running", progress, result: null } });
    const products = (h.starts[0]?.products ?? []).flatMap((p: { id: string; title: string }, k: number) => {
      const of = made(p.id, k);
      return of === null ? [] : [{ id: p.id, title: p.title, path: "/account/products/7/edit", note: "", unknownTags: ["harvest"], leftTags: [], ...of }];
    });
    const submitted = products.filter((p: { state: string }) => p.state === "draft" || p.state === "published").length;
    return json({ run: { runId: "r1", job: "creative", state: "ended", progress: null, result: { reason: "", submitted, stuck: [], steps: [], products, publish: true, ...end } } });
  }));
  return h;
}

async function send(items: ExportedItem[], formats = ALL, stop = new AbortController()): Promise<{ summary: UploadBatchSummary; steps: UploadProgressStep[] }> {
  const steps: UploadProgressStep[] = [];
  const running = executeStockUploadBatch(planOf(items, formats), {
    root: folderOf(items), bridgeUrl: "http://127.0.0.1:1", signal: stop.signal, loadCreds: async () => { throw new Error("no password is asked for"); }, onProgress: (s) => { steps.push(s); },
  });
  return { summary: await running, steps };
}
const statusOf = (item: ExportedItem) => getStockHistory()[item.id]?.[CREATIVE_ID];
const badgesOf = (item: ExportedItem) => getRowBadgeState().assigned[item.id] ?? [];

beforeEach(() => {
  localStorage.clear(); drawn.length = 0;
  resetAdobeRun(); resetStockHistory(); resetRowBadges(); setRowBadgeState(badgesOn({}));
  saveCreativeSettings({ ...CREATIVE_DEFAULTS, ai: "no", by: "window" });
});

describe("Creative Market in the stock list", () => {
  it("is there for everybody, also with settings saved before it, and is not switched on by itself", () => {
    const old = { ...DEFAULT_STOCK_STATE, presets: DEFAULT_STOCK_STATE.presets.slice(0, 3), checkedTargets: ["adobe-stock"], targetOptions: {} };
    const now = parseStockPresetState(JSON.stringify(old));
    expect(now.presets.find((p) => p.id === CREATIVE_ID)).toEqual(CREATIVE_PRESET);
    expect([now.checkedTargets, now.targetOptions?.[CREATIVE_ID]]).toEqual([["adobe-stock"], CREATIVE_OPTIONS[CREATIVE_ID]]);
  });
});

describe("what a product says", () => {
  const source = { id: "a", title: "Food Icons", metadata: { title: " Healthy food icons ", description: "Concepts of nutrition.", tags: ["icon", " vector ", "icon", ""] }, packed: ["a.jpg", "a.svg", "a.eps"], size: { width: 5500, height: 3000 }, prices: { Personal: 9 }, files: { sale: "s", previews: ["p", "w"] }, strokes: false };

  it("comes from the metadata and the files", () => {
    expect(creativeProductOf(source)).toEqual({
      id: "a", title: "Food Icons", tags: ["icon", "vector"], size: "3640x1985", prices: { Personal: 9 }, files: { sale: "s", previews: ["p", "w"] }, seo: { title: "Healthy food icons", description: "Concepts of nutrition." },
      paragraphs: ["Concepts of nutrition.", "Included files: JPG, SVG and EPS in one ZIP file. Size of the artwork: 5500 × 3000 px."],
    });
    expect(creativeProductOf({ ...source, packed: [] }).paragraphs[1]).toMatch(/^One ZIP file\. Size/);
  });

  it("line icons: the description says that all strokes are editable and their width can be changed (user, 2026-12-30)", () => {
    const said = (packed: string[], strokes = true) => creativeProductOf({ ...source, packed, strokes }).paragraphs;
    expect(said(source.packed)).toEqual(["Concepts of nutrition.", "All strokes are editable, and their width can be changed (SVG and EPS files).", expect.stringMatching(/^Included files/)]);
    expect([said(["a.jpg", "a.eps"])[1], said([])[1]]).toEqual(["All strokes are editable, and their width can be changed (EPS file).", "All strokes are editable, and their width can be changed."]);
    expect([said(["a.jpg"]).length, said(source.packed, false).length]).toEqual([2, 2]); // a picture has no strokes; other styles have shapes
  });

  it("only what is made of line icons alone counts as that; what cannot be told does not", () => {
    const of = (id: string | undefined, sheetStyles?: string[]) => isLineStroke({ recordPath: sheetStyles ? "_artboard_sheets/a/r.json" : "x/r.json", record: { pair: id === undefined ? undefined : { id } }, sheetStyles } as never);
    expect([of("pair_1"), of("pair_1~colored_wiggle"), of(undefined)]).toEqual([true, false, false]);
    expect([of("s", [BASE_STYLE]), of("s", [BASE_STYLE, "bold_geometric"]), of("s", [])]).toEqual([true, false, false]);
  });

  it("has dimensions the site takes, in the same proportions; the text tells the real size", () => {
    const of = (width: number, height: number) => creativeProductOf({ ...source, size: { width, height } });
    expect([[5811, 2752], [3640, 10920], [2000, 21840], [1200, 1200]].map(([w, h]) => of(w, h).size)).toEqual(["3640x1724", "3640x10920", "1000x10920", "1200x1200"]);
    expect(of(5811, 2752).paragraphs[1]).toContain("5811 × 2752 px");
  });

  it("cuts the texts for search engines at a word", () => {
    expect([cutAtWord("one two three", 9), cutAtWord("one two", 7), cutAtWord("fruit, basket", 7), cutAtWord("abcdefgh", 4)]).toEqual(["one two", "one two", "fruit", "abcd"]);
    const long = creativeProductOf({ ...source, metadata: { ...source.metadata, title: "word ".repeat(30), description: "word ".repeat(80) } });
    expect([long.seo.title.length <= 55, long.seo.description.length <= 155]).toEqual([true, true]);
  });

  it("gets the user's answers, and none without an answer about AI", () => {
    expect(creativeFormOf(CREATIVE_DEFAULTS)).toBeNull();
    expect(creativeFormOf({ ...CREATIVE_DEFAULTS, ai: "yes" })).toEqual({
      category: "Icons", subcategory: "Outline", dpi: 72, ai: true, properties: ["Layered", "Dimensions", "DPI", "Vector"],
    });
  });

  it("says that more than 100 at once wait for the next upload", () => {
    const tasks = Array.from({ length: 103 }, (_n, k) => ({ targetId: CREATIVE_ID, itemId: `i${k}`, format: "eps" as const }));
    expect([collectCreativeWarnings([CREATIVE_PRESET], tasks), collectCreativeWarnings([CREATIVE_PRESET], tasks.slice(3))]).toEqual([[expect.stringMatching(/at most 100 products.*3 stay/)], []]);
  });
});

describe("the saved answers", () => {
  it("come back as they were, and a damaged one is the default", () => {
    const own = { subcategory: "Solid", personal: 20, commercial: 30, extended: 90, dpi: 300, ai: "yes", finish: "publish", priceRows: [{ from: 6, personal: 9, commercial: 12, extended: 40 }], by: "plugin" } as const;
    saveCreativeSettings(own);
    expect(loadCreativeSettings()).toEqual(own);
    expect(creativeSettingsOf({ subcategory: "Neon", personal: 0, commercial: "9", extended: 1.5, dpi: -1, ai: true, finish: "now", by: "robot" })).toEqual(CREATIVE_DEFAULTS);
    localStorage.setItem(CREATIVE_SETTINGS_KEY, "{broken");
    expect(loadCreativeSettings()).toEqual(CREATIVE_DEFAULTS);
  });

  it("end with Publish unless a draft was chosen; the draft of the first version was nobody's choice", () => {
    expect(CREATIVE_DEFAULTS.finish).toBe("publish");
    localStorage.setItem(CREATIVE_SETTINGS_KEY, JSON.stringify({ v: 1, ...CREATIVE_DEFAULTS, personal: 15, ai: "no", finish: "draft" }));
    expect(loadCreativeSettings()).toEqual({ ...CREATIVE_DEFAULTS, personal: 15, ai: "no", finish: "publish" });
    saveCreativeSettings({ ...CREATIVE_DEFAULTS, finish: "draft" });
    expect(loadCreativeSettings().finish).toBe("draft");
  });

  it("hold the upload back while the AI question is open, for this stock only", () => {
    saveCreativeSettings(CREATIVE_DEFAULTS);
    expect(creativeRefusal([CREATIVE_PRESET])).toMatch(/Answer Yes or No first/);
    expect(creativeRefusal(DEFAULT_STOCK_STATE.presets.slice(0, 2))).toBeNull();
  });

  it("reads the helper's products strictly", () => {
    expect(creativeMadeOf([{ id: "a", state: "sold" }, null, { id: "b", state: "draft", path: "https://evil.example/x", note: 5, unknownTags: ["x", 1] }]))
      .toEqual([{ id: "b", title: "", state: "draft", path: "", note: "", unknownTags: ["x"], leftTags: [] }]);
  });
});

describe("the two previews", () => {
  const read = (svg: string) => new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;

  const SHEET = '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 5460 2730" width="5460" height="2730" preserveAspectRatio="none"><rect width="5460" height="2730" fill="#EBFAF7"/><rect y="2400" width="5460" height="330" fill="#3F4962"/><path d="M9 2500h9" fill="#fff"/><g fill="none" stroke="#175044"><path d="M900 500h3000v1000"/></g></svg>';
  const frameOf = (svg: string) => { const root = read(svg), inner = root.firstElementChild!; return { size: root.getAttribute("viewBox"), inner, at: ["x", "y", "width", "height"].map((n) => Number(inner.getAttribute(n))) }; };

  it("show the whole artboard as it is in the middle of 1820 × 1214, with nothing around it", () => {
    const { size, inner, at } = frameOf(framedPair(SHEET, true)[0]);
    expect([size, inner.getAttribute("viewBox"), at, inner.hasAttribute("preserveAspectRatio")]).toEqual(["0 0 1820 1214", "0 0 5460 2730", [0, 152, 1820, 910], false]);
    expect([...inner.querySelectorAll("rect")].map((r) => [r.getAttribute("height"), r.getAttribute("fill")])).toEqual([["2730", "#EBFAF7"], ["330", "#3F4962"]]);
  });

  it("show only the icons of a line sheet on white, over the whole picture", () => {
    const { inner, at } = frameOf(framedPair(SHEET, true)[1]);
    expect([at.map(Math.round), [...inner.querySelectorAll("rect,path")].map((el) => el.closest("g")?.localName), inner.querySelector("path")!.getAttribute("stroke")]).toEqual([[0, 0, 1820, 1214], ["g"], "#000000"]);
  });

  it("work without a viewBox", () => {
    expect(framedPair('<svg xmlns="http://www.w3.org/2000/svg" width="40px" height="20px"><path d="M0 0h9"/></svg>', false)[0]).toContain('viewBox="0 0 40 20"');
  });
});

describe("sending", () => {
  it("hands over a ZIP and two previews per artboard and starts ONE run with all products", async () => {
    const h = helper(() => ({ state: "draft" }));
    const { summary, steps } = await send(SHEETS.slice(0, 2));
    expect(h.files.map((f) => f.name)).toEqual(["Nice_garden-0.zip", "Nice_garden-0.jpg", "Nice_garden-0_white.jpg", "Nice_garden-1.zip", "Nice_garden-1.jpg", "Nice_garden-1_white.jpg"]);
    expect(Object.keys((await JSZip.loadAsync(h.files[0].bytes)).files)).toEqual(["Nice_garden-0.jpg", "Nice_garden-0.svg", "Nice_garden-0.eps"]);
    expect(h.starts).toHaveLength(1);
    expect(h.starts[0]).toMatchObject({
      publish: true, form: { category: "Icons", subcategory: "Outline", ai: false },
      products: [{ id: SHEETS[0].id, title: "Title garden-0", tags: ["a", "b", "c", "d", "e"], files: { sale: "f1", previews: ["f2", "f3"] }, size: expect.stringMatching(/^\d{4}x\d{4}$/) }, { files: { sale: "f4", previews: ["f5", "f6"] } }],
    });
    expect(drawn.filter((d) => d.target.width === 1820 && d.target.height === 1214)).toHaveLength(4);
    expect(summary).toMatchObject({ uploadedFiles: 6, failedFiles: 0, lastError: null });
    expect(SHEETS.slice(0, 2).map((i) => [statusOf(i)?.status, statusOf(i)?.formats, badgesOf(i)])).toEqual([["uploaded", ["raster", "svg", "eps"], [CREATIVE_ID]], ["uploaded", ["raster", "svg", "eps"], [CREATIVE_ID]]]);
    expect(steps[0].label).toMatch(/preparing ZIP and previews 1 of 2 · Title garden-0/);
  });

  it("sends the package's own ZIP when only ZIP is chosen", async () => {
    const h = helper(() => ({ state: "draft" }));
    await send(SHEETS.slice(0, 1), { raster: false, svg: false, eps: false, zip: true });
    expect(Object.keys((await JSZip.loadAsync(h.files[0].bytes)).files)).toEqual(["Nice_garden-0.svg", "Nice_garden-0.eps"]);
    expect(h.starts[0].products[0].paragraphs.slice(1)).toEqual([expect.stringMatching(/^All strokes are editable/), expect.stringMatching(/^One ZIP file\./)]);
  });

  it("tells every row what became of it: made, refused, not known, not reached", async () => {
    const said = ["published", "failed", "unknown"] as const;
    helper((_id, k) => ({ state: said[k], note: k === 0 ? "" : `reason ${k}` }), { ok: false, code: "page", reason: "it stopped" });
    const { summary } = await send(SHEETS);
    expect(SHEETS.map((i) => [statusOf(i)?.status, statusOf(i)?.error, badgesOf(i)])).toEqual([["uploaded", null, [CREATIVE_ID]], ["failed", "reason 1", []], ["failed", "reason 2", []]]);
    expect(summary).toMatchObject({ uploadedFiles: 3, failedFiles: 6 });
    helper((_id, k) => (k === 0 ? { state: "draft" } : null), { ok: false, code: "auth", reason: "nobody signed in" });
    resetAdobeRun();
    await send(SHEETS.slice(0, 2));
    expect(statusOf(SHEETS[1])).toMatchObject({ status: "failed", error: "nobody signed in" });
  });

  it("starts nothing without the AI answer, and nothing while another run works", async () => {
    saveCreativeSettings(CREATIVE_DEFAULTS);
    const h = helper(() => ({ state: "draft" }));
    expect((await send(SHEETS.slice(0, 1))).summary).toMatchObject({ uploadedFiles: 0, lastError: expect.stringMatching(/generative AI/) });
    saveCreativeSettings({ ...CREATIVE_DEFAULTS, ai: "no" });
    adobeSlot.value = { runId: "x", job: "submit", auto: false, matched: null, live: null, again: null, end: null, cancelling: false, open: false };
    expect((await send(SHEETS.slice(0, 1))).summary.lastError).toMatch(/another run/);
    expect([h.files, h.starts]).toEqual([[], []]);
  });

  it("a sheet of line icons is sent with the words about its strokes, one with another style without", async () => {
    const h = helper(() => ({ state: "draft" })), [line, mixed] = SHEETS;
    await send([{ ...line, sheetStyles: [BASE_STYLE] }, { ...mixed, sheetStyles: [BASE_STYLE, "colored_wiggle"] }]);
    expect(h.starts[0].products.map((p: { paragraphs: string[] }) => p.paragraphs.some((words) => words.startsWith("All strokes are editable")))).toEqual([true, false]);
  }, 15_000);

  it("shows the robot on the upload's bar, and Cancel stops the robot", async () => {
    const stop = new AbortController();
    const live = { phase: "tags", round: 2, total: 2, submitted: 1, name: "Title garden-1", waitUntil: null };
    const h = helper((_id, k) => (k === 0 ? { state: "draft" } : null), { ok: false, code: "cancelled" }, (now) => {
      if (now.looks === 2) stop.abort();
      return now.cancels === 0 ? live : null;
    });
    const { summary, steps } = await send(SHEETS.slice(0, 2), ALL, stop);
    expect(steps.find((s) => s.label.includes("Adding the tags"))).toMatchObject({ done: 3, total: 6, phase: "uploading", label: "Creative Market · product 2 of 2 · Adding the tags · Title garden-1" });
    expect(h.cancels).toBe(1);
    expect(summary).toMatchObject({ cancelled: true, uploadedFiles: 3, failedFiles: 0 });
    expect([badgesOf(SHEETS[0]), badgesOf(SHEETS[1])]).toEqual([[CREATIVE_ID], []]);
  }, 15_000);

  it("finds the run again after a reload and marks what was made", async () => {
    const h = helper(() => ({ state: "draft" }));
    h.starts.push({ products: [{ id: SHEETS[0].id, title: "Title garden-0" }] });
    localStorage.setItem("iconSplitter.stockUpload.adobeRun.v1", JSON.stringify({ runId: "r1", ended: false, auto: false, job: "creative" }));
    resumeAdobeRun("http://127.0.0.1:1");
    await vi.waitFor(() => { expect(adobeSlot.value?.end?.products).toHaveLength(1); }, { timeout: 5000 });
    expect([statusOf(SHEETS[0])?.status, badgesOf(SHEETS[0]), adobeSlot.value?.open]).toEqual(["uploaded", [CREATIVE_ID], true]);
  });
});
