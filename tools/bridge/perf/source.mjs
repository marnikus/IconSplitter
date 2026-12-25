// tools/bridge/perf/source.mjs — the one meter process of this helper (2026-12-25, docs/current/sor/performance.md).
// `ask(line)` sends one line to meter.cs and answers its one line of JSON, or null. Questions go one after another; the
// process is started by the first one and ends by itself when the helper is gone (its input closes). One that hangs or
// dies is started again a few times, then left alone: a broken meter must never cost the PC anything.
// Without Windows: the whole processor and the memory only, read by Node, no extra process.
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MB = 1024 * 1024;

function nodeReading() {
  const times = os.cpus().map((c) => c.times), all = times.reduce((n, t) => n + t.user + t.nice + t.sys + t.irq + t.idle, 0);
  const idle = times.reduce((n, t) => n + t.idle, 0), total = os.totalmem();
  return { cpu: [Math.round(all - idle), Math.round(all)], ramMb: [Math.round((total - os.freemem()) / MB), Math.round(total / MB)], gpu: null, disk: null, graphicsMb: [], processes: [] };
}

const parsed = (line) => { try { const v = JSON.parse(line); return v.error === undefined ? v : null; } catch { return null; } };

/** The running process: `lines(cb)` gives its next line to `cb`, or null once it is gone. */
function startMeter(spawnFn) {
  const args = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", path.join(HERE, "meter.ps1"), "-Source", path.join(HERE, "meter.cs")];
  const child = spawnFn("powershell.exe", args, { stdio: ["pipe", "pipe", "ignore"], windowsHide: true });
  const meter = { child, gone: false, next: null };
  let text = "", ready = false;
  const end = () => { meter.gone = true; meter.next?.(null); };
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    const lines = (text + chunk).split("\n");
    text = lines.pop();
    for (const line of lines) if (ready) meter.next?.(parsed(line)); else ready = true; // the first line only says it runs
  });
  child.on("exit", end); child.on("error", end); child.stdin.on("error", end);
  return meter;
}

export function createMeterSource({ spawnFn = spawn, platform = process.platform, timeoutMs = 20_000, restarts = 3 } = {}) {
  let meter = null, failed = 0, last = Promise.resolve();
  const drop = () => { meter?.child.kill(); meter = null; };
  function one(line, waitMs) {
    if (meter?.gone) { meter = null; failed += 1; }
    if (meter === null && failed > restarts) return null;
    meter ??= startMeter(spawnFn);
    const asked = meter;
    return new Promise((resolve) => {
      const timer = setTimeout(() => { asked.next = null; failed += 1; drop(); resolve(null); }, waitMs);
      asked.next = (answer) => { asked.next = null; clearTimeout(timer); resolve(answer); };
      asked.child.stdin.write(`${line}\n`);
    });
  }
  return {
    ask(line) {
      if (platform !== "win32") return Promise.resolve(line.startsWith("now") ? nodeReading() : null);
      const wait = timeoutMs + (line.startsWith("watch ") ? Number(line.slice(6)) : 0);
      last = last.then(() => one(line, wait));
      return last;
    },
    stop: drop,
  };
}
