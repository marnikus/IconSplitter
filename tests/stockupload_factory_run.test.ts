// @vitest-environment happy-dom
// stockupload_factory_run.test.ts — ▶ Run of an upload factory (2026-12-22, docs/current/sor/stock-upload-factory.md):
// the lines go one after another as the user's manual chain does — each its own upload run with its own history
// record — under ONE start, one progress bar and one Cancel. The helper is a stubbed fetch: nothing leaves the test.
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ADOBE_STOCK_PRESET, DEFAULT_STOCK_STATE, GETTY_IMAGES_PRESET } from "../src/lib/stockupload/presets";
import type { ExportedItem, StockFtpPreset } from "../src/lib/stockupload/types";
import { getRowBadgeState, resetRowBadges, setRowBadgeState } from "../src/upload/rowbadgestore";
import { batchesForStock, resetStockUploadBatches } from "../src/stockupload/batchhistorystore";
import { planFactory, stockPool } from "../src/stockupload/factorydraw";
import type { UploadFactory } from "../src/stockupload/factorymodel";
import { runFactory } from "../src/stockupload/factoryrun";
import { resetFtpCredentialsForTests, saveFtpCredentials } from "../src/stockupload/keystore";
import { createStockRefs, type StockModelAction, type StockUploadModel } from "../src/stockupload/model";
import { DEFAULT_STOCK_PREFS, type StockUploadPrefs } from "../src/stockupload/prefsstore";
import { ALL_STOCK_FILTER, type StockListFilter } from "../src/stockupload/rowlist";
import type { UploadProgressStep } from "../src/stockupload/runupload";
import type { OpsCtx } from "../src/stockupload/uploadops";
import { FakeDir, FakeFile } from "./helpers/fakefs";
import { badgesOn, packages } from "./helpers/factoryitems";

const line = (count: number, filter: Partial<StockListFilter>) => ({ id: `${count}-${JSON.stringify(filter)}`, count, filter: { ...ALL_STOCK_FILTER, ...filter } });
const DAILY: UploadFactory = { id: "f1", stockId: "adobe-stock", name: "Adobe daily", updatedAt: "", lines: [
  line(3, { kind: "single", style: "base" }), line(2, { kind: "single", style: "colored_wiggle" }), line(4, { kind: "sheets", style: "base" }),
] };
const eps = { eps: true, jpg: false };
const ITEMS = [...packages("line", 6, eps), ...packages("wiggle", 5, { ...eps, style: "colored_wiggle" }), ...packages("sheet", 3, { ...eps, sheet: true })];

function folderOf(items: readonly ExportedItem[]): FakeDir {
  const root = new FakeDir("stock_ws");
  for (const file of items.flatMap((i) => Object.values(i.files)).filter((f) => f !== null)) {
    const parts = file.relPath.split("/");
    let dir = root;
    for (const name of parts.slice(0, -1)) {
      const next = (dir.children.get(name) as FakeDir | undefined) ?? new FakeDir(name);
      dir.children.set(name, next);
      dir = next;
    }
    dir.children.set(file.fileName, new FakeFile(file.fileName, 100, 1, `bytes of ${file.fileName}`));
  }
  return root;
}

let sent: string[] = [];
let asked: string[] = [];
let onUpload: (name: string) => { ok: boolean; reason?: string } = () => ({ ok: true });
let onHealth: () => void = () => undefined;
let healthy = true;

function panel(prefs: Partial<StockUploadPrefs> = {}, items = ITEMS) {
  const steps: Array<UploadProgressStep | null> = [], said: Array<[string, boolean]> = [];
  const model = { prefs: { ...DEFAULT_STOCK_PREFS, ...prefs }, uploading: false, progress: null, dialog: { kind: "factory" } } as unknown as StockUploadModel;
  const r = createStockRefs();
  r.root.current = folderOf(items);
  const dispatch = (a: StockModelAction) => {
    if (a.type !== "patch") return;
    Object.assign(model, a.patch);
    if ("progress" in a.patch) steps.push(a.patch.progress ?? null);
  };
  const c = { model, items, checked: ["line-0"], presetState: DEFAULT_STOCK_STATE, rowBadges: getRowBadgeState(), r, dispatch,
    say: (m: string, err = false) => { said.push([m, err]); }, runScan: vi.fn() } as unknown as OpsCtx;
  const plan = (f = DAILY) => planFactory(f, stockPool(ADOBE_STOCK_PRESET, { items, presetState: DEFAULT_STOCK_STATE, rowBadges: getRowBadgeState(), combine: false }));
  return { c, steps, said, plan, last: () => steps[steps.length - 1] };
}

beforeEach(async () => {
  localStorage.clear();
  resetStockUploadBatches();
  resetRowBadges();
  setRowBadgeState(badgesOn({}));
  sent = []; asked = []; healthy = true; onUpload = () => ({ ok: true }); onHealth = () => undefined;
  await resetFtpCredentialsForTests();
  await saveFtpCredentials("adobe-stock", { username: "member", password: "test-only" });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const at = new URL(url).pathname;
    asked.push(at);
    if (at === "/health") { onHealth(); if (!healthy) throw new TypeError("Failed to fetch"); return new Response(JSON.stringify({ ftps: { ready: true }, sftp: { ready: true } }), { status: 200 }); }
    if (at === "/ftps/upload") {
      const name = (JSON.parse(atob((init?.headers as Record<string, string>)["x-ftps-config"])) as { fileName: string }).fileName;
      sent.push(name);
      const out = onUpload(name);
      return new Response(JSON.stringify(out.ok ? { ok: true, bytes: 1 } : { ok: false, code: "ftp", reason: out.reason }), { status: out.ok ? 200 : 502 });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("▶ Run", () => {
  it("sends exactly what was shown: line after line, only to this stock, and marks it", async () => {
    const p = panel();
    const plan = p.plan();
    await runFactory(p.c, DAILY, plan);
    expect(sent).toEqual(plan.lines.flatMap((l) => l.plan.tasks.map((t) => t.fileName)));
    expect(sent.map((n) => n.replace(/^Nice_|-\d+\.eps$/g, ""))).toEqual(["line", "line", "line", "wiggle", "wiggle", "sheet", "sheet", "sheet"]);
    const badged = getRowBadgeState().assigned;
    expect(Object.keys(badged)).toHaveLength(8);
    expect(Object.values(badged).every((ids) => ids.join() === "adobe-stock")).toBe(true);
    expect(p.c.checked).toEqual(["line-0"]); // the user's own checks are not touched
  });

  it("one bar over all lines, naming the line, and an end that says what each line sent", async () => {
    const p = panel();
    await runFactory(p.c, DAILY, p.plan());
    const live = p.steps.filter((s) => s !== null && s.complete !== true) as UploadProgressStep[];
    expect(live.every((s) => s.total === 8)).toBe(true);
    expect(live.slice(1).map((s) => s.done)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(live[4].label).toMatch(/^Adobe daily · line 2 of 3 · /);
    expect(new Set(p.steps.map((s) => s?.runId)).size).toBe(1);
    expect(p.last()).toMatchObject({ complete: true, done: 8, total: 8, failed: 0, stopped: false });
    expect(p.last()?.label).toBe("Factory “Adobe daily”: 8 icons uploaded to Adobe Stock — line 1: 3 of 3 · line 2: 2 of 2 · line 3: 3 of 4 (only 3 were ready)");
    expect(p.c.model.uploading).toBe(false);
    expect(p.said.at(-1)?.[1]).toBe(false);
  });

  it("tells Auto upload what became of it, and leaves the window the user has open", async () => {
    const p = panel();
    expect(await runFactory(p.c, DAILY, p.plan(), true)).toEqual({ files: 8, failed: 0, cancelled: false, reason: null });
    expect(p.c.model.dialog).toEqual({ kind: "factory" });
    onUpload = () => ({ ok: false, reason: "disk full" });
    setRowBadgeState(badgesOn({}));
    const bad = panel();
    expect(await runFactory(bad.c, DAILY, bad.plan(), true)).toMatchObject({ files: 0, failed: 3, cancelled: false, reason: expect.stringContaining("disk full") });
    healthy = false;
    const down = panel();
    const end = await runFactory(down.c, DAILY, down.plan(), true);
    expect(end).toMatchObject({ files: 0, failed: 0 });
    expect(end.reason).not.toBeNull();
  });

  it("each line is its own record in Upload history, with the factory, the line and what it drew as its note", async () => {
    const p = panel();
    await runFactory(p.c, DAILY, p.plan());
    const runs = batchesForStock("adobe-stock").reverse();
    expect(runs.map((b) => [b.uploadedCount, b.note])).toEqual([
      [3, "Factory “Adobe daily” · line 1 of 3 · Single icons · Line stroke · 3 random"],
      [2, "Factory “Adobe daily” · line 2 of 3 · Single icons · Colored wiggle · 2 random"],
      [3, "Factory “Adobe daily” · line 3 of 3 · Sheets · Line stroke · 4 random"],
    ]);
    expect(new Set(runs.map((b) => b.id)).size).toBe(3);
  });

  it("the tab's Limit does not cut a factory, and files are numbered only when Random batches is ticked", async () => {
    const plain = panel({ uploadLimit: 1 });
    await runFactory(plain.c, DAILY, plain.plan());
    expect(sent).toHaveLength(8);
    expect(sent.every((n) => n.startsWith("Nice_"))).toBe(true);
    sent = [];
    setRowBadgeState(badgesOn({}));
    const mixed = panel({ randomBatches: true });
    await runFactory(mixed.c, DAILY, mixed.plan());
    expect(sent.map((n) => n.slice(0, 5))).toEqual(["0001-", "0002-", "0003-", "0001-", "0002-", "0001-", "0002-", "0003-"]);
  });

  it("a double click starts one run", async () => {
    const p = panel(), plan = p.plan();
    await Promise.all([runFactory(p.c, DAILY, plan), runFactory(p.c, DAILY, plan)]);
    expect(sent).toHaveLength(8);
    expect(p.said.some(([m, err]) => err && /already running/.test(m))).toBe(true);
  });

  it("Cancel while the helper is still being asked sends nothing", async () => {
    const p = panel();
    onHealth = () => p.c.r.abort.current?.abort();
    await runFactory(p.c, DAILY, p.plan());
    expect(sent).toEqual([]);
    expect(batchesForStock("adobe-stock")).toEqual([]);
    expect(p.last()).toMatchObject({ complete: true, stopped: true, done: 0 });
    expect(p.c.r.abort.current).toBeNull();
  });

  it("Cancel during a line keeps what was sent and starts no further line", async () => {
    const p = panel();
    onUpload = () => { if (sent.length === 2) p.c.r.abort.current?.abort(); return { ok: true }; };
    await runFactory(p.c, DAILY, p.plan());
    expect(sent).toHaveLength(2);
    expect(p.last()).toMatchObject({ stopped: true, done: 2, total: 8 });
    expect(p.last()?.label).toBe("Factory “Adobe daily” stopped: 2 icons uploaded to Adobe Stock — line 1: 2 of 3 · line 2: not started · line 3: not started");
    expect(batchesForStock("adobe-stock").map((b) => [b.uploadedCount, b.cancelled])).toEqual([[2, true]]);
  });

  it("one refused file is counted and the run goes on", async () => {
    const p = panel();
    onUpload = () => (sent.length === 2 ? { ok: false, reason: "disk quota" } : { ok: true });
    await runFactory(p.c, DAILY, p.plan());
    expect(sent).toHaveLength(8);
    expect(p.last()).toMatchObject({ done: 7, failed: 1 });
    expect(p.last()?.label).toMatch(/line 1: 2 of 3 \(1 file failed: disk quota\)/);
    expect(p.said.at(-1)).toEqual([expect.stringMatching(/^⚠ Factory.*7 icons uploaded/), false]); // a warning, no error
  });

  it("a line whose few icons all fail does not stop the others", async () => {
    const p = panel();
    onUpload = () => (sent.length > 3 && sent.length <= 5 ? { ok: false, reason: "bad file" } : { ok: true });
    await runFactory(p.c, DAILY, p.plan());
    expect(sent).toHaveLength(8);
    expect(p.last()).toMatchObject({ failed: 2, done: 6 });
    expect(p.last()?.label).toMatch(/line 1: 3 of 3 · line 2: 0 of 2 \(2 files failed: bad file\) · line 3: 3 of 4/);
    expect(p.last()?.label).not.toMatch(/stopped|not started/);
  });

  it("a small first line that fails does not stop the others either: one or two files say nothing about the connection", async () => {
    const p = panel();
    const small = { ...DAILY, lines: [{ ...DAILY.lines[0], count: 1 }, ...DAILY.lines.slice(1)] };
    onUpload = () => (sent.length === 1 ? { ok: false, reason: "bad file" } : { ok: true });
    await runFactory(p.c, small, p.plan(small));
    expect(p.last()).toMatchObject({ failed: 1, done: 5 });
  });

  it("a line of which nothing arrived stops the rest: the site is not asked again and again", async () => {
    const p = panel();
    onUpload = () => ({ ok: false, reason: "login refused" });
    await runFactory(p.c, DAILY, p.plan());
    expect(sent).toHaveLength(3);
    expect(p.last()?.label).toMatch(/stopped.*line 1: 0 of 3 \(3 files failed: login refused\) · line 2: not started · line 3: not started/);
  });

  it("a line with nothing to draw is passed over and said", async () => {
    const p = panel({}, ITEMS.filter((i) => !i.id.startsWith("wiggle")));
    await runFactory(p.c, DAILY, p.plan());
    expect(sent).toHaveLength(6);
    expect(p.last()?.label).toMatch(/line 2: nothing was ready/);
    expect(batchesForStock("adobe-stock")).toHaveLength(2);
  });

  it("follows ⇪ Upload's own rules per protocol: an API key alone is a sign-in, a local batch stock is refused with its own reason", async () => {
    const p = panel(), getty = GETTY_IMAGES_PRESET, one = { ...DAILY, stockId: getty.id, lines: [line(2, { kind: "single", style: "base" })] };
    const planFor = (stock: StockFtpPreset) => {
      const presetState = { ...DEFAULT_STOCK_STATE, presets: DEFAULT_STOCK_STATE.presets.map((x) => (x.id === stock.id ? stock : x)) };
      return planFactory(one, stockPool(stock, { items: ITEMS, presetState, rowBadges: getRowBadgeState(), combine: false }));
    };
    await saveFtpCredentials(getty.id, { username: "", password: "", apiKey: "test-only" });
    await runFactory(p.c, one, planFor(getty));
    expect(p.said.at(-1)?.[0]).not.toMatch(/sign-in/);
    expect(asked[0]).toBe("/health");
    await resetFtpCredentialsForTests();
    asked = [];
    await runFactory(p.c, one, planFor({ ...getty, protocol: "esp-batch" }));
    expect(asked).toEqual([]);
    expect(p.said.at(-1)?.[0]).toMatch(/line 1: 0 of 2 \(.*local/i);
    expect(p.said.at(-1)?.[0]).not.toMatch(/sign-in/);
  });

  it("does not start without a sign-in, without the helper, or with nothing ready — says why, and can run afterwards", async () => {
    const p = panel();
    healthy = false;
    await runFactory(p.c, DAILY, p.plan());
    expect(p.said.at(-1)?.[0]).toMatch(/helper is not running/);
    healthy = true;
    await resetFtpCredentialsForTests();
    asked = [];
    await runFactory(p.c, DAILY, p.plan());
    expect(p.said.at(-1)).toEqual(["No saved sign-in for Adobe Stock — save it in the stock panel first", true]);
    expect(asked).toEqual([]);
    await runFactory(p.c, { ...DAILY, lines: [line(3, { search: "nothing like it" })] }, p.plan({ ...DAILY, lines: [line(3, { search: "nothing like it" })] }));
    expect(p.said.at(-1)?.[0]).toMatch(/No line has an icon/);
    expect(sent).toEqual([]);
    expect([p.c.model.uploading, p.c.model.progress, p.c.r.abort.current]).toEqual([false, null, null]);
    await saveFtpCredentials("adobe-stock", { username: "member", password: "test-only" });
    await runFactory(p.c, DAILY, p.plan());
    expect(sent).toHaveLength(8);
  });
});
