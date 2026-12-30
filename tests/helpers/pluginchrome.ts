// pluginchrome.ts — a hidden Chrome of its own with an unpacked plugin in it, for the end-to-end test of the Creative
// Market plugin. Chrome takes a plugin from a program only over its debugging pipe; what the plugin does goes over
// no such line: it works as it does in the user's Chrome.

import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Readable, Writable } from "node:stream";

export interface PluginChrome { id: string; send(method: string, params?: object): Promise<any>; stop(): Promise<void> }

export async function chromeWithPlugin(exe: string, folder: string): Promise<PluginChrome> {
  const profile = mkdtempSync(path.join(tmpdir(), "plugin-chrome-"));
  const child = spawn(exe, ["--headless=new", "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check",
    // Beside other tests a window at the lowest priority gets no turn for half a minute. Its clocks stay slow, which one case is about.
    "--disable-renderer-backgrounding", "about:blank"],
    { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const to = child.stdio[3] as Writable, from = child.stdio[4] as Readable, waiting = new Map<number, (message: any) => void>();
  let rest = "", last = 0;
  from.on("data", (chunk: Buffer) => {
    const parts = (rest + chunk.toString("utf8")).split("\0");
    rest = parts.pop()!;
    for (const part of parts) { const message = JSON.parse(part); waiting.get(message.id)?.(message); }
  });
  to.on("error", () => undefined);
  const send = (method: string, params: object = {}) => new Promise<any>((resolve, reject) => {
    last += 1;
    waiting.set(last, (message) => { if (message.error) reject(new Error(message.error.message)); else resolve(message.result); });
    to.write(`${JSON.stringify({ id: last, method, params })}\0`);
  });
  const stop = async () => {
    const gone = new Promise((resolve) => { child.once("exit", resolve); });
    void send("Browser.close").catch(() => null);
    await Promise.race([gone, new Promise((resolve) => { setTimeout(resolve, 5000); })]);
    child.kill();
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* the system clears its temp folder */ }
  };
  const { id } = await send("Extensions.loadUnpacked", { path: folder });
  return { id, send, stop };
}
