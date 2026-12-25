// @vitest-environment node
// perf_start.test.ts — the performance meter in the running helper (2026-12-25, tools/bridge/server.mjs, updategate.mjs;
// docs/current/sor/performance.md): its addresses answer, `--no-perf` measures nothing, updates have readable names.
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { commitTitle } from "../tools/bridge/updategate.mjs";

let child: ChildProcess | null = null, dir = "", printed = "";
afterEach(async () => { if (child !== null) { const gone = new Promise((r) => child?.once("exit", r)); child.kill(); await gone; child = null; } if (dir !== "") rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); dir = ""; });
const PORT = 48300 + (process.pid % 500), BASE = `http://127.0.0.1:${PORT}`;
async function helper(...flags: string[]) {
  dir = mkdtempSync(path.join(tmpdir(), "perf-start-"));
  child = spawn(process.execPath, ["tools/bridge/server.mjs", "--port", String(PORT), "--dist", dir, "--no-update-watch", "--library", path.join(dir, "l.sqlite"), "--library-settings", path.join(dir, "home", "databases.json"), ...flags], { stdio: ["ignore", "pipe", "ignore"] });
  printed = ""; child.stdout?.on("data", (c: Buffer) => { printed += c.toString(); });
  for (let i = 0; i < 100; i++) { if (await fetch(`${BASE}/health`).then(() => true, () => false)) return; await new Promise((r) => setTimeout(r, 50)); }
  throw new Error("the helper did not start");
}
const post = async (url: string, body: unknown) => { const r = await fetch(`${BASE}${url}`, { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() as Record<string, unknown> }; };
const history = () => post("/perf/history", { hours: 1, used: true, points: 10, mark: null });

describe("the helper", () => {
  it("measures nothing and makes no file before a page asks; then its numbers lie beside its other files", async () => {
    await helper();
    expect(existsSync(path.join(dir, "home", "performance"))).toBe(false);
    expect(await history()).toMatchObject({ status: 200, body: { ok: true, since: null, paused: false } });
    expect(existsSync(path.join(dir, "home", "performance", "performance.sqlite"))).toBe(true);
  }, 20_000);
  it("does not fill its window with the page's reports, but still tells about a refused one", async () => {
    await helper();
    const beat = { page: "p", front: true, used: true, freezeMs: 0, clicks: 0, clickMs: 0, doing: "", jobs: [] };
    expect((await post("/perf/beat", beat)).status).toBe(200); await history();
    await expect.poll(() => printed).toContain("/perf/history");
    expect(printed).not.toContain("/perf/beat");
    expect((await post("/perf/beat", {})).status).toBe(400);
    await expect.poll(() => printed).toContain("/perf/beat → 400");
  }, 20_000);
  it("--no-perf: says that it does not measure, and makes no file", async () => {
    await helper("--no-perf");
    expect((await history()).status).toBe(503);
    expect(existsSync(path.join(dir, "home", "performance"))).toBe(false);
  }, 20_000);
  it("an update is named by its commit's title, without the technical prefix", async () => {
    expect(await commitTitle(process.cwd(), "HEAD")).toMatch(/^[^:]{3,}/);
    expect(await commitTitle(process.cwd(), "0000000")).toBeNull();
  });
});

describe("the page", () => {
  it("starts its meter with the app, after the first picture; the button is left of Lazy previews on every tab", () => {
    const start = readFileSync("src/start.tsx", "utf8"), shell = readFileSync("src/ui/Workbench.tsx", "utf8");
    expect(start.indexOf("startPageMeter()")).toBeGreaterThan(start.indexOf(".render("));
    expect(shell).toMatch(/<PerfButton \/>\s*<LazyPreviewsToggle \/>/);
  });
});
