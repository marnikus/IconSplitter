// yield.ts — cooperative scheduling helpers to keep UI responsive (RULE 5/7)
// Small tasks (<50ms) keep INP good; heavy pixel work yields between steps

export function yieldToUI(): Promise<void> {
  return new Promise((r) => setTimeout(r, 0));
}

export function yieldToFrame(): Promise<void> {
  return new Promise((r) => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => setTimeout(r, 0));
    } else {
      setTimeout(r, 16);
    }
  });
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Time-budgeted yield: cooperative only when the caller has actually held the
 * thread longer than `budgetMs`. Replaces fixed per-step yields that cost a
 * macrotask round-trip each (33 per split — see archive/2026-10-15-split-speed).
 */
export function yieldBudget(budgetMs = 24): () => Promise<void> {
  let last = Date.now();
  return async () => {
    const now = Date.now();
    if (now - last < budgetMs) return;
    await yieldToUI();
    last = Date.now();
  };
}

/** The page's turn, now: a message, not a timer — timers are slowed down in a tab in the background. */
function pageTurn(): Promise<void> {
  if (typeof MessageChannel !== "function") return yieldToUI();
  return new Promise((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => { port1.close(); done(); };
    port2.postMessage(0);
  });
}

export type Breathe = () => Promise<void>;

/**
 * For work in many small pieces side by side (a folder scan, 2026-12-26): each piece asks first, and after `sliceMs` of
 * work ALL of them wait for one turn of the page, then go on for another slice. Short enough that the mouse stays smooth.
 */
export function breather(sliceMs = 8): Breathe {
  let since = performance.now(), turn: Promise<void> | null = null;
  return async () => {
    while (turn !== null || performance.now() - since >= sliceMs) {
      turn ??= pageTurn().then(() => { turn = null; since = performance.now(); });
      await turn;
    }
  };
}
