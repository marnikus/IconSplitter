// @vitest-environment happy-dom
// A stock gets all files chosen for it of an icon, or none (2026-12-25, user: "is it possible that the factory can
// upload without EPS or JPG if it is a necessary object …? if so fix this bug. It never uploads without having all
// parts … only the full ones"). 123RF had got ten artboards as an EPS alone and refused each of them.
import { beforeEach, describe, expect, it } from "vitest";
import { fileNames, incompleteRows, missingFormats } from "../src/lib/stockupload/filegate";
import { applySubmittedUploadPolicy, buildStockUploadPlan } from "../src/lib/stockupload/plan";
import { ADOBE_STOCK_PRESET, DEFAULT_STOCK_STATE, GETTY_WEB_PRESET } from "../src/lib/stockupload/presets";
import { RF123_FORMATS, RF123_PRESET } from "../src/lib/stockupload/rf123";
import type { ExportedItem, StockFormatFlags, StockFtpPreset } from "../src/lib/stockupload/types";
import { limitStockUploadPlan } from "../src/lib/stockupload/uploadlimit";
import { getStockHistory, resetStockHistory } from "../src/stockupload/historystore";
import { planFactory, stockPool } from "../src/stockupload/factorydraw";
import { ALL_STOCK_FILTER } from "../src/stockupload/rowlist";
import { executeStockUploadBatch } from "../src/stockupload/runupload";
import { getRowBadgeState, resetRowBadges, setRowBadgeState } from "../src/upload/rowbadgestore";
import { badgesOn, folderOf, packages } from "./helpers/factoryitems";

const EPS_ONLY: StockFormatFlags = { raster: false, svg: false, eps: true, zip: false };
const png = (items: ExportedItem[]): ExportedItem[] =>
  items.map((i) => ({ ...i, files: { ...i.files, raster: { ...i.files.raster!, fileName: `${i.stem}.png`, ext: "png" as const } } }));
const FULL = packages("full", 2), NO_JPG = packages("nojpg", 1, { jpg: false }), NO_EPS = packages("noeps", 1, { eps: false }), PNG = png(packages("png", 1));
const ALL = [...FULL, ...NO_JPG, ...NO_EPS, ...PNG];

const planOf = (items: ExportedItem[], presets: StockFtpPreset[] = [RF123_PRESET], badges: Record<string, string[]> = {}) => buildStockUploadPlan({
  items, checkedIds: items.map((i) => i.id), presets, checkedTargets: presets.map((p) => p.id), formats: EPS_ONLY, submittedBadgeIdsByItem: badges,
  targetOptions: { "123rf": { formats: RF123_FORMATS, combineTitleDescription: false }, "getty-images-web": { formats: RF123_FORMATS, combineTitleDescription: false } },
});
const filesTo = (plan: ReturnType<typeof planOf>, id: string) => plan.tasks.filter((t) => t.targetId === id).map((t) => t.fileName);

describe("the plan", () => {
  it("leaves an icon out for the stock it is incomplete for, and only for that one", () => {
    const plan = planOf(ALL, [RF123_PRESET, ADOBE_STOCK_PRESET]);
    expect(filesTo(plan, "123rf")).toEqual(["Nice_full-0.jpg", "Nice_full-0.eps", "Nice_full-1.jpg", "Nice_full-1.eps"]);
    expect(filesTo(plan, "adobe-stock")).toEqual(["Nice_full-0.eps", "Nice_full-1.eps", "Nice_nojpg-0.eps", "Nice_png-0.eps"]);
    expect(incompleteRows(plan.skippedMissing)).toEqual([
      { stock: "123RF", stems: ["Nice_nojpg-0", "Nice_noeps-0", "Nice_png-0"], lacks: ["raster", "eps"] },
      { stock: "Adobe Stock", stems: ["Nice_noeps-0"], lacks: ["eps"] },
    ]);
    expect(plan.warnings.join()).not.toMatch(/both an EPS and a JPG/); // what does not go needs no warning
  });

  it("takes no PNG for a JPG where the stock takes none", () => {
    const of = (stock: StockFtpPreset) => missingFormats(PNG[0], RF123_FORMATS, stock);
    expect([of(RF123_PRESET), of(GETTY_WEB_PRESET), of(ADOBE_STOCK_PRESET)]).toEqual([["raster"], ["raster"], []]);
    expect(fileNames(["eps", "raster"])).toBe("JPG and EPS");
  });

  it("does not start with nothing complete, and says what is missing where", () => {
    expect(planOf([...NO_JPG, ...PNG]).preflightErrors).toEqual(["Nothing can be sent — a stock gets all files of an icon or none: 123RF would miss the JPG of 2 rows."]);
    expect(planOf(ALL).preflightErrors).toEqual([]);
  });

  it("does not name a row that is on the stock already, unless it is to go again", () => {
    const plan = planOf([...FULL, ...NO_JPG], [RF123_PRESET], { "nojpg-0": ["123rf"] });
    expect(applySubmittedUploadPolicy(plan, []).skippedMissing).toEqual([]);
    expect(applySubmittedUploadPolicy(plan, ["123rf"]).skippedMissing).toHaveLength(1);
  });

  it("names them with a Limit too", () => {
    expect(limitStockUploadPlan(planOf(ALL), 1, () => 0).skippedMissing).toHaveLength(3);
  });
});

describe("the factory", () => {
  it("does not draw them, and says which file is missing", () => {
    const pool = stockPool(RF123_PRESET, { items: ALL, presetState: { ...DEFAULT_STOCK_STATE, formats: EPS_ONLY, targetOptions: { "123rf": { formats: RF123_FORMATS, combineTitleDescription: false } } }, rowBadges: badgesOn({}), combine: false });
    const plan = planFactory({ lines: [{ id: "l", count: 5, filter: { ...ALL_STOCK_FILTER } }] }, pool);
    expect(plan.lines[0]).toMatchObject({ ready: 2, icons: 2, noFile: 3, lacks: ["raster", "eps"] });
    expect(plan.files).toBe(4);
  });
});

describe("sending", () => {
  const badged = () => Object.entries(getRowBadgeState().assigned).filter(([, ids]) => ids.includes("123rf")).map(([id]) => id);
  let cancel = new AbortController();
  beforeEach(() => { localStorage.clear(); resetStockHistory(); resetRowBadges(); setRowBadgeState(badgesOn({})); cancel = new AbortController(); });

  async function send(refuse: (name: string) => string | null, root = folderOf(FULL)) {
    const sent: string[] = [], told: string[] = [];
    const out = await executeStockUploadBatch(planOf(FULL), {
      root: root as never, bridgeUrl: "http://127.0.0.1:1", signal: cancel.signal,
      loadCreds: async () => ({ username: "u", password: "p" }), closeSessionFn: async () => undefined,
      onTaskResult: (task, res) => { told.push(`${task.fileName}: ${res.ok ? "ok" : res.reason}`); },
      uploadFn: async (input) => {
        sent.push(input.fileName);
        const reason = refuse(input.fileName);
        return reason === null ? { ok: true, bytes: 1 } : { ok: false, code: "ftp", reason, serverCertSha256: null };
      },
    });
    return { sent, told, out };
  }

  it("reads every file of an icon before the first one goes: one that is gone keeps all of them here", async () => {
    const root = folderOf([{ ...FULL[0], files: { ...FULL[0].files, eps: null } }, FULL[1]]);
    const { sent, told } = await send(() => null, root);
    expect(sent).toEqual(["Nice_full-1.jpg", "Nice_full-1.eps"]);
    expect(told.slice(0, 2)).toEqual([
      "Nice_full-0.jpg: not sent: Nice_full-0.eps is missing, and 123RF gets all files of an icon or none", "Nice_full-0.eps: Nice_full-0.eps could not be read",
    ]);
    expect(badged()).toEqual(["full-1"]);
  });

  it("keeps the rest of an icon here once one file was refused, and goes on with the next icon", async () => {
    const { sent, told } = await send((name) => (name === "Nice_full-0.jpg" ? "STOR: 553 not allowed" : null));
    expect(sent).toEqual(["Nice_full-0.jpg", "Nice_full-1.jpg", "Nice_full-1.eps"]);
    expect(told[1]).toBe("Nice_full-0.eps: not sent: Nice_full-0.jpg did not arrive");
  });

  it("marks an icon as on the stock only when all its files arrived: a half one is sent whole the next time", async () => {
    await send((name) => (name === "Nice_full-0.eps" ? "STOR: 553 not allowed" : null));
    expect(getStockHistory()["full-0"]["123rf"].status).toBe("partial");
    expect(badged()).toEqual(["full-1"]);
  });

  it("finishes the icon that is under way when the user cancels, and starts no other", async () => {
    const { sent, out } = await send((name) => { if (name === "Nice_full-0.jpg") cancel.abort(); return null; });
    expect(sent).toEqual(["Nice_full-0.jpg", "Nice_full-0.eps"]);
    expect(out).toMatchObject({ cancelled: true, uploadedFiles: 2 });
    expect(badged()).toEqual(["full-0"]);
  });
});
