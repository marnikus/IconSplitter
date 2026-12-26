// turns.test.ts — many small pieces of work on the page itself, one after another (lib/turns.ts, 2026-12-26).
import { describe, expect, it, vi } from "vitest";
import { createTurns } from "../src/lib/turns";
import { sleep } from "../src/lib/yield";

const busy = (ms: number) => { const until = performance.now() + ms; while (performance.now() < until); };

describe("work in turns", () => {
  it("runs in the order it was asked for, never all at once: the page gets its turn in between", async () => {
    const inTurn = createTurns(4), done: number[] = [];
    let turns = 0;
    const timer = setInterval(() => { turns += 1; }, 0);
    for (let i = 0; i < 30; i += 1) inTurn(() => { busy(3); done.push(i); });
    expect(done.length).toBeLessThan(5);
    await vi.waitFor(() => expect(done).toHaveLength(30), 3000);
    clearInterval(timer);
    expect(done).toEqual(Array.from({ length: 30 }, (_, i) => i));
    expect(turns).toBeGreaterThan(3);
  });
  it("one taken out before its turn does not run, and one that fails stops nobody else", async () => {
    const inTurn = createTurns(2), done: string[] = [];
    const failed = vi.fn();
    process.on("unhandledRejection", failed);
    inTurn(() => { done.push("a"); });
    const drop = inTurn(() => { done.push("b"); });
    inTurn(() => { throw new Error("cannot be built"); });
    inTurn(() => { done.push("c"); });
    drop();
    await sleep(30);
    expect(done).toEqual(["a", "c"]);
    inTurn(() => { done.push("d"); });
    await sleep(20);
    expect(done).toEqual(["a", "c", "d"]);
    process.off("unhandledRejection", failed);
    expect(failed).not.toHaveBeenCalled();
  });
});
