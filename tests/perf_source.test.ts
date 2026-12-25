// @vitest-environment node
// perf_source.test.ts — the running meter process (2026-12-25, tools/bridge/perf/source.mjs; docs/current/sor/performance.md).
// User: "make sure no performance issue after adding this feature". One process, asked by line, never two at once; one that
// dies is started again a few times and then left alone. On Windows the real meter is asked too, and its cost is measured.
import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it } from "vitest";
// @ts-expect-error — a plain .mjs module of the helper
import { createMeterSource } from "../tools/bridge/perf/source.mjs";

type Source = { ask: (line: string) => Promise<Record<string, unknown> | null>; stop: () => void };
const running: Source[] = [];
afterEach(() => { for (const s of running.splice(0)) s.stop(); });

/** A meter process that answers each line with what `say` returns (null = silence). */
function fakeSpawn(say: (line: string) => string | null) {
  const made: Array<EventEmitter & { killed: boolean; lines: string[] }> = [];
  const spawnFn = () => {
    const child = Object.assign(new EventEmitter(), { killed: false, lines: [] as string[], stdout: new EventEmitter(), stderr: new EventEmitter(), stdin: Object.assign(new EventEmitter(), { write(text: string) { const line = text.trim(); child.lines.push(line); const a = say(line); if (a !== null) queueMicrotask(() => child.stdout.emit("data", Buffer.from(`${a}\n`))); return true; }, end: () => undefined }), kill() { child.killed = true; child.emit("exit", null); } });
    Object.assign(child.stdout, { setEncoding: () => undefined });
    made.push(child); queueMicrotask(() => child.stdout.emit("data", '{"ready":true}\n'));
    return child;
  };
  return { made, spawnFn };
}
const make = (say: (line: string) => string | null, over: Record<string, unknown> = {}) => { const f = fakeSpawn(say); const s = createMeterSource({ spawnFn: f.spawnFn, platform: "win32", timeoutMs: 40, ...over }) as Source; running.push(s); return { ...f, s }; };

describe("the meter process", () => {
  it("is started by the first question only, and answers each question with its own answer", async () => {
    const { made, s } = make((l) => JSON.stringify({ line: l }));
    expect(made).toHaveLength(0);
    expect(await Promise.all([s.ask("now 1"), s.ask("tree 2")])).toEqual([{ line: "now 1" }, { line: "tree 2" }]);
    expect(made).toHaveLength(1);
  });

  it("an answer that arrives in pieces is put together; one that is not JSON is no answer", async () => {
    const { made, s } = make(() => null);
    const wait = s.ask("now 1");
    await new Promise((r) => setTimeout(r, 5));
    const out = (made[0] as unknown as { stdout: EventEmitter }).stdout;
    out.emit("data", '{"cpu":'); out.emit("data", "[1,2]}\n");
    expect(await wait).toEqual({ cpu: [1, 2] });
    const again = s.ask("now 1"); await new Promise((r) => setTimeout(r, 5)); out.emit("data", "oops\n");
    expect(await again).toBeNull();
  });

  it("one that does not answer in time is ended and started again — a few times, then no more", async () => {
    const { made, s } = make(() => null, { restarts: 2 });
    for (let i = 0; i < 5; i++) expect(await s.ask("now 1")).toBeNull();
    expect(made).toHaveLength(3);
    expect(made.every((c) => c.killed)).toBe(true);
  });

  it("without Windows only the processor and the memory are read, with no extra process", async () => {
    const { made, s } = make(() => "{}", { platform: "linux" });
    expect(await s.ask("now 1")).toMatchObject({ cpu: [expect.any(Number), expect.any(Number)], ramMb: [expect.any(Number), expect.any(Number)], gpu: null, processes: [] });
    expect(await s.ask("watch 100")).toBeNull();
    expect(made).toHaveLength(0);
  });

  it.skipIf(process.platform !== "win32")("the real one reads this PC, and twenty readings cost it less than a second of work", async () => {
    const s = createMeterSource() as Source; running.push(s);
    const first = await s.ask(`now ${process.pid}`);
    expect(first).toMatchObject({ cpu: [expect.any(Number), expect.any(Number)], processes: [[process.pid, expect.any(Number), expect.any(Number), expect.any(Number)]] });
    const own = ((await s.ask(`tree ${process.pid}`)) as { pids: number[] }).pids;
    expect(own).toContain(process.pid);
    const work = async () => ((await s.ask(`now ${own.join(",")}`)) as { processes: number[][] }).processes.filter((p) => p[0] !== process.pid).reduce((n, p) => n + p[1], 0);
    const before = await work();
    for (let i = 0; i < 20; i++) await s.ask(`now ${process.pid}`);
    expect((await work()) - before).toBeLessThan(1000);
  }, 30_000);
});
