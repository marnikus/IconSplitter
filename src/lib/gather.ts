// gather.ts — many small results handed over in groups (2026-12-24). A sheet of 1,300 pictures repaints whole for every
// one that comes in: one by one that was 367 paintings and 7 s with the page never free to read on. The first result is
// given at once; those that follow within `ms` are given together, in their order, and React draws them once.
export type Gather = (give: () => void) => void;

export function createGather(ms: number): Gather {
  let waiting: (() => void)[] = [], timer: ReturnType<typeof setTimeout> | null = null, last = -Infinity;
  const later = () => { timer = setTimeout(giveAll, Math.max(0, last + ms - performance.now())); };
  const giveAll = () => {
    timer = null;
    last = performance.now();
    const now = waiting;
    waiting = [];
    let given = 0;
    try {
      for (const give of now) { given += 1; give(); }
    } finally {
      if (given < now.length) { waiting = [...now.slice(given), ...waiting]; if (timer === null) later(); }
    }
  };
  return (give) => {
    waiting.push(give);
    if (timer !== null) return;
    if (performance.now() - last >= ms) giveAll();
    else later();
  };
}
