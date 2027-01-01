// takenrows.ts — rows that left a long list, kept so that Undo puts them back at once (2027-01-01, docs/current/sor/
// library-icon-leaves.md). Reading such a list again takes seconds, in which an undone removal looked like an undo that did
// nothing. The list is read again all the same: what stands here is how the row was when it left.

/** More than any undo is likely to need; the newest stay. */
const MAX_KEPT = 2000;

export interface TakenRows<T> {
  /** The rows that leave `rows`, each with its place. */
  take: (rows: readonly T[], leaves: (row: T) => boolean) => void;
  /** `rows` with the kept ones that come back at their places; the same list when there are none. */
  putBack: (rows: readonly T[], returns: (row: T) => boolean) => readonly T[];
}

export function takenRows<T>(idOf: (row: T) => string, max = MAX_KEPT): TakenRows<T> {
  const kept = new Map<string, { row: T; at: number }>();
  return {
    take: (rows, leaves) => {
      rows.forEach((row, at) => { if (leaves(row)) kept.set(idOf(row), { row, at }); });
      for (const id of [...kept.keys()].slice(0, Math.max(0, kept.size - max))) kept.delete(id);
    },
    putBack: (rows, returns) => {
      const back = [...kept].filter(([, one]) => returns(one.row)), listed = new Set(rows.map(idOf));
      for (const [id] of back) kept.delete(id);
      const missing = back.filter(([id]) => !listed.has(id)).map(([, one]) => one).sort((a, b) => a.at - b.at);
      if (missing.length === 0) return rows;
      const out = [...rows];
      for (const { row, at } of missing) out.splice(at, 0, row);
      return out;
    },
  };
}
