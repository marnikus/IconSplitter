// limiter.ts — at most N file-system operations in flight (2026-11-06). The
// File System Access API answers each listing / open with real latency (a
// cloud-synced folder most of all); doing them strictly one at a time is what
// made a 1000-pair scan slow. A bounded pool keeps the drive busy without
// flooding it, and results keep the caller's order.

export type Limiter = <T>(work: () => Promise<T>) => Promise<T>;

export function createLimiter(max: number): Limiter {
  const size = Math.max(1, Math.floor(max));
  let active = 0;
  let waiting: (() => void)[] = [], first = 0; // the queue starts at `first`: `shift` moves all of a long one (2026-12-26)
  const next = () => {
    const go = waiting[first];
    if (go === undefined) { active -= 1; return; }
    first += 1; // the place goes straight to the one waiting: free for a moment, a newcomer took it too
    if (first === waiting.length) { waiting = []; first = 0; }
    go();
  };
  return async <T>(work: () => Promise<T>): Promise<T> => {
    if (active >= size) await new Promise<void>((resolve) => waiting.push(resolve));
    else active += 1;
    try {
      return await work();
    } finally {
      next();
    }
  };
}

/** `fn` over every item with at most `max` running; results in item order. */
export function mapLimited<T, R>(items: readonly T[], max: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const limit = createLimiter(max);
  return Promise.all(items.map((item) => limit(() => fn(item))));
}
