// tools/bridge/library/lease.mjs — one window at a time does the automatic work (2026-12-24,
// docs/current/sor/stock-upload-auto.md). The browser's own lock knows the windows of ONE browser at ONE address;
// since the state is in the database, Auto upload is on in every browser that opens the app, and two of them would
// upload twice. The helper remembers who has it: until that window lets go, or was not heard of for a while.
const held = new Map();
/** A page in the background may be slowed to one tick a minute. */
const HOLD_MS = 150_000;

export function lease({ name, id, ms, release }) {
  if (typeof name !== "string" || typeof id !== "string" || name === "" || id === "") throw new Error("a lease needs a name and who asks");
  const now = Date.now(), has = held.get(name);
  const free = has === undefined || has.id === id || has.until <= now;
  if (release === true) { if (has?.id === id) held.delete(name); return { mine: false }; }
  if (free) held.set(name, { id, until: now + Math.max(1, Math.min(Number.isFinite(ms) ? ms : HOLD_MS, HOLD_MS)) });
  return { mine: free };
}

export const forgetLeases = () => held.clear();
