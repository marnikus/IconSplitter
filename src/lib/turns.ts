// turns.ts — hundreds of small pieces of work that must run on the page itself (2026-12-26: a grid builds an export text
// for every icon in view): one after another in the order they came, with a turn for the page after every slice, so the
// mouse stays smooth. A piece nobody wants any more — its icon was scrolled away — is taken out before its turn.
import { breather } from "./yield";

/** Queues a piece, which must not throw; the answer takes it out again. */
export type InTurn = (work: () => void) => () => void;

export function createTurns(sliceMs = 8): InTurn {
  const waiting = new Set<() => void>();
  let running = false;
  const run = async () => {
    running = true;
    const breathe = breather(sliceMs);
    while (waiting.size > 0) {
      await breathe();
      const [next] = waiting; // whoever was first; none when all were taken out meanwhile
      if (next === undefined) break;
      waiting.delete(next);
      next();
    }
    running = false;
  };
  const start = () => { void run().catch(() => { running = false; if (waiting.size > 0) start(); }); }; // one failed: the others still get their turn
  return (work) => {
    const piece = () => work();
    waiting.add(piece);
    if (!running) start();
    return () => { waiting.delete(piece); };
  };
}
