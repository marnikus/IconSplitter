// @vitest-environment happy-dom
// The helper's Creative Market run: what a request may ask for, where the files and the
// sign-in are kept, one run at a time, and nothing left on the disk afterwards.

import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { creativeHeaded, creativeProfileDir } from "../tools/bridge/creativeweb/browser.mjs";
import { createFileBox, fileName } from "../tools/bridge/creativeweb/files.mjs";
import { parseStart } from "../tools/bridge/creativeweb/routes.mjs";
import { createCreativeRuns } from "../tools/bridge/creativeweb/run.mjs";
import { STOCK_PAGES } from "../tools/bridge/stocklogin.mjs";
import { fakeProduct, FORM } from "./fixtures/creativeweb/fakestate.mjs";
import { FAST, localCreative } from "./fixtures/creativeweb/localpage";

const WANT = { products: [fakeProduct()], form: FORM, publish: false };
const root = mkdtempSync(path.join(tmpdir(), "creative-box-"));
afterEach(() => { document.body.innerHTML = ""; });
afterAll(() => { rmSync(root, { recursive: true, force: true }); });

describe("createCreativeRuns", () => {
  it("runs once at a time, keeps the result, and lets go of the files", async () => {
    const { page } = localCreative(), done = vi.fn();
    const runs = createCreativeRuns({ open: async () => ({ ok: true, page, close: vi.fn() }), timing: FAST, done });
    const first = runs.start(WANT);
    if (!first.ok) throw new Error("not started");
    expect(runs.start(WANT)).toMatchObject({ ok: false, code: "busy", runId: first.runId, reason: expect.stringMatching(/Creative Market run is already working/) });
    await first.finished;
    expect(runs.look(first.runId)).toMatchObject({ job: "creative", state: "ended", result: { ok: true, submitted: 1, products: [{ id: "item-1", state: "draft" }] } });
    expect([runs.holds(), done.mock.calls.length]).toEqual([true, 1]);
  });

  it("lets go of them too when no browser opens, and says why", async () => {
    const done = vi.fn(), runs = createCreativeRuns({ open: async () => ({ ok: false, code: "browser", reason: "no Chrome here" }), timing: FAST, done });
    const run = runs.start({ ...WANT, publish: true });
    if (!run.ok) throw new Error("not started");
    expect(await run.finished).toEqual({ ok: false, code: "browser", reason: "no Chrome here", submitted: 0, submits: 0, tried: null, unsure: 0, stuck: [], steps: [], inNew: null, asked: [], products: [], publish: true });
    expect(done).toHaveBeenCalledTimes(1);
  });
});

describe("the files", () => {
  it("lie under their own name until the run is over", () => {
    const box = createFileBox(root), token = box.put("food_0B.zip", Buffer.from("abc"))!, other = box.put("food_0B.zip", Buffer.from("de"))!;
    expect([path.basename(box.pathOf(token)!), readFileSync(box.pathOf(token)!, "utf8"), readFileSync(box.pathOf(other)!, "utf8")]).toEqual(["food_0B.zip", "abc", "de"]);
    const at = box.pathOf(token)!;
    box.clear();
    expect([existsSync(at), box.pathOf(token), readdirSync(root)]).toEqual([false, null, []]);
  });

  it("nobody started a run with are cleared an hour later, but never under a running one", () => {
    let now = 0;
    const box = createFileBox(root, () => now), old = box.put("a.zip", Buffer.from("a"))!;
    now = 7_200_000;
    box.put("b.zip", Buffer.from("b"), false);
    expect(box.pathOf(old)).not.toBeNull();
    now = 14_400_000;
    box.put("c.zip", Buffer.from("c"));
    expect(box.pathOf(old)).toBeNull();
    box.clear();
  });

  it.each([["food & pear.jpg", "food & pear.jpg"], ["C:\\x\\..\\food.zip", "food.zip"], ["../../food.zip", "food.zip"], ["a?b*.zip", "a_b_.zip"], ["x.exe", null], [".zip", null], ["", null], [null, null]])("take the name %j as %j", (raw, name) => {
    expect(fileName(raw)).toBe(name);
  });
});

describe("the request", () => {
  const body = (patch: object = {}) => JSON.stringify({ products: [{ ...fakeProduct(), files: { sale: "s", previews: ["p", "w"] } }], form: FORM, publish: true, ...patch });
  const priced = (prices: unknown, form: object = FORM) => JSON.stringify({ products: [{ ...fakeProduct(), files: { sale: "s", previews: ["p", "w"] }, prices }], form, publish: true });
  const pathOf = (token: unknown) => (typeof token === "string" ? `C:/box/${token}` : null);

  it("has a price per product; a page of before 2026-12-30 sends one for all", () => {
    const want = (text: string) => { const got = parseStart(text, pathOf); return got.ok ? [got.want.products[0].prices, got.want.form] : got.reason; };
    expect(want(priced({ Personal: 9 }))).toEqual([{ Personal: 9 }, FORM]);
    expect(want(priced(undefined, { ...FORM, prices: { Personal: 14 } }))).toEqual([{ Personal: 14 }, FORM]);
  });

  it("names the files it handed over, and gets their places on the disk", () => {
    expect(parseStart(body(), pathOf)).toEqual({ ok: true, want: { products: [{ ...fakeProduct(), files: { sale: "C:/box/s", previews: ["C:/box/p", "C:/box/w"] } }], form: FORM, publish: true, by: "window" } });
    expect(["plugin", "robot", undefined].map((by) => (parseStart(body({ by }), pathOf) as { want: { by: string } }).want.by)).toEqual(["plugin", "window", "window"]);
    expect(parseStart(body({ publish: "yes" }), pathOf)).toMatchObject({ ok: true, want: { publish: false } });
  });

  it.each([
    ["no JSON", "{", /not a JSON object/], ["no products", body({ products: [] }), /1 to 100 products/], ["a file nobody handed over", body({ products: [fakeProduct(1, { files: { sale: "s" } as never })] }), /product 1 has no/],
    ["a product without keywords", body({ products: [{ ...fakeProduct(), files: { sale: "s", previews: ["p", "w"] }, tags: [] }] }), /product 1 has no/],
    ["no answer about AI", body({ form: { ...FORM, ai: undefined } }), /answer of the product form is missing/], ["a price of nothing", priced({ Personal: 0 }), /product 1 has no .*prices/], ["no price at all", priced(undefined), /product 1 has no .*prices/],
  ])("is refused with %s", (_what, text, reason) => {
    expect(parseStart(text, pathOf)).toEqual({ ok: false, reason: expect.stringMatching(reason) });
  });

  it("knows only files of its own box", () => {
    expect(parseStart(body())).toMatchObject({ ok: false });
  });
});

describe("the browser window", () => {
  it("keeps the sign-in in Getty's profile, as every stock does", () => {
    expect(creativeProfileDir({ GETTY_WEB_HEADED: "1", GETTY_WEB_PROFILE: path.resolve("getty") })).toBe(path.resolve("getty"));
    expect(creativeProfileDir({ CREATIVE_WEB_PROFILE: path.resolve("own"), GETTY_WEB_HEADED: "1", GETTY_WEB_PROFILE: path.resolve("getty") })).toBe(path.resolve("own"));
    expect(creativeProfileDir({})).toMatch(/creative-market-profile$/);
    expect(creativeHeaded({})).toBe(true);
  });

  it("is one of the pages of stock_login.bat", () => {
    expect(STOCK_PAGES.filter((page: string) => page.startsWith("https://creativemarket.com/"))).toHaveLength(1);
  });
});
