// Uploading to Shutterstock (2026-12-23, user: "create and test now the uploading to Shutterstock … let try the factory
// upload first"): a file whose connection breaks goes once more on a new one (in November up to 38 % of a run was lost),
// and what Shutterstock's own help pages say is told before anything is sent. The real wire: tests/bridge_ftps.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BridgeUploadResult } from "../src/lib/stockupload/bridgeclient";
import { buildStockUploadPlan } from "../src/lib/stockupload/plan";
import { ADOBE_STOCK_PRESET, DEFAULT_STOCK_STATE, SHUTTERSTOCK_PRESET } from "../src/lib/stockupload/presets";
import type { StockFtpPreset } from "../src/lib/stockupload/types";
import { planFactory, stockPool } from "../src/stockupload/factorydraw";
import { ALL_STOCK_FILTER } from "../src/stockupload/rowlist";
import { executeStockUploadBatch } from "../src/stockupload/runupload";
import { badgesOn, folderOf, packages } from "./helpers/factoryitems";

const ITEMS = packages("line", 3, { eps: true, jpg: true });
const EPS = { raster: false, svg: false, eps: true, zip: false };
const planOf = (target: StockFtpPreset, formats = EPS) => buildStockUploadPlan({ items: ITEMS, checkedIds: ITEMS.map((i) => i.id), presets: [target], checkedTargets: [target.id], formats });
const no = (code: string, reason: string) => ({ ok: false, code, reason, serverCertSha256: null }) as BridgeUploadResult;

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** One run whose uploads answer in this order, then always "ok"; what was sent, and how it ended. */
async function run(target: StockFtpPreset, answers: BridgeUploadResult[], onSend: (n: number, stop: AbortController) => void = () => undefined) {
  const sent: string[] = [], stop = new AbortController();
  const done = executeStockUploadBatch(planOf(target), {
    root: folderOf(ITEMS) as never, bridgeUrl: "http://127.0.0.1:1", signal: stop.signal, loadCreds: async () => ({ username: "u", password: "p" }), closeSessionFn: async () => undefined,
    uploadFn: async (input) => { sent.push(input.fileName); onSend(sent.length, stop); return answers.shift() ?? { ok: true, bytes: 1 }; },
  });
  await vi.runAllTimersAsync();
  return { sent: sent.map((n) => n.replace(/^Nice_|\.eps$/g, "")), out: await done };
}

describe("a broken connection", () => {
  it.each([["network", "FTPS control connection closed unexpectedly"], ["timeout", "TCP connection timed out"], ["ftp", "transfer did not complete cleanly: 426 Connection closed"]])("%s: the file goes once more and is not counted as failed", async (code, reason) => {
    const { sent, out } = await run(SHUTTERSTOCK_PRESET, [no(code, reason)]);
    expect(sent).toEqual(["line-0", "line-0", "line-1", "line-2"]);
    expect(out).toMatchObject({ uploadedFiles: 3, failedFiles: 0, lastError: null });
  });

  it("is a failure of that one file when it breaks twice; the others go on", async () => {
    const { sent, out } = await run(SHUTTERSTOCK_PRESET, [no("network", "read ECONNRESET"), no("network", "read ECONNRESET")]);
    expect(sent).toEqual(["line-0", "line-0", "line-1", "line-2"]);
    expect(out).toMatchObject({ uploadedFiles: 2, failedFiles: 1, lastError: expect.stringMatching(/ECONNRESET/) });
  });

  it.each([["auth", "login rejected (530)"], ["ftp", "STOR rejected: 553 file name not allowed"], ["helper-down", "cannot reach local helper"], ["cert", "certificate warning"]])("%s is an answer, not a broken line: never sent twice", async (code, reason) => {
    expect((await run(SHUTTERSTOCK_PRESET, [no(code, reason)])).sent).toEqual(["line-0", "line-1", "line-2"]);
  });

  it("sends nothing more after Cancel", async () => {
    const { sent } = await run(SHUTTERSTOCK_PRESET, [no("network", "upload cancelled")], (_n, stop) => stop.abort());
    expect(sent).toEqual(["line-0"]);
  });

  it("leaves Adobe Stock as it is", async () => {
    expect((await run(ADOBE_STOCK_PRESET, [no("network", "read ECONNRESET")])).sent).toEqual(["line-0", "line-1", "line-2"]);
  });
});

describe("what Shutterstock wants, said before anything is sent", () => {
  const AI = /does not accept AI-generated content/;
  it("says in the factory and in the upload window that AI-generated content is not accepted there", () => {
    const pool = stockPool(SHUTTERSTOCK_PRESET, { items: ITEMS, presetState: { ...DEFAULT_STOCK_STATE, formats: EPS }, rowBadges: badgesOn({}), combine: false });
    expect(planFactory({ lines: [{ id: "l", count: 2, filter: { ...ALL_STOCK_FILTER } }] }, pool).warnings).toEqual([expect.stringMatching(AI)]);
    expect(planOf(SHUTTERSTOCK_PRESET).warnings).toEqual([expect.stringMatching(AI)]);
    expect(planOf(ADOBE_STOCK_PRESET).warnings.join()).not.toMatch(AI);
  });

  it("a line can be kept to the icons with a badge of the user's own, for example made by hand", () => {
    const badges = badgesOn({ "line-1": ["hand"] });
    const src = { items: ITEMS, presetState: { ...DEFAULT_STOCK_STATE, formats: EPS }, combine: false, rowBadges: { ...badges, catalog: [...badges.catalog, { ...badges.catalog[0], id: "hand", name: "Hand made" }] } };
    const plan = planFactory({ lines: [{ id: "l", count: 9, filter: { ...ALL_STOCK_FILTER, badge: "hand" } }] }, stockPool(SHUTTERSTOCK_PRESET, src));
    expect(plan.lines[0].plan.tasks.map((t) => t.itemId)).toEqual(["line-1"]);
  });

  it("says that a JPEG beside the EPS is not needed", () => {
    expect(planOf(SHUTTERSTOCK_PRESET, { ...EPS, raster: true }).warnings.join()).toMatch(/makes its own preview from the EPS/);
    expect(planOf(SHUTTERSTOCK_PRESET).warnings.join()).not.toMatch(/own preview/);
  });
});
