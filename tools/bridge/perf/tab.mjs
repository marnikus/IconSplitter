// tools/bridge/perf/tab.mjs — which browser process is the app's own tab (2026-12-25, docs/current/sor/performance.md).
// Windows does not tell which tab a process belongs to. So the page keeps one background thread busy in a known on/off
// pattern (src/perf/findtab.ts) while the meter reads the processor time of every browser process about every 60 ms;
// the process that worked when the pattern was on, and rested when it was off, is the tab. Pure: no processes here.

/** The tab must follow the pattern this clearly (1 = a whole core), and this much better than any other process. */
const CLEAR = 0.45, BETTER = 0.25;

/** The processor time of column `c` at the moment `at`, between two readings. */
function timeAt(rows, c, at) {
  const i = Math.max(1, rows.findIndex((r) => r[0] >= at));
  const [a, b] = [rows[i - 1], rows[i]];
  return a[c] + ((b[c] - a[c]) * (at - a[0])) / Math.max(1, b[0] - a[0]);
}

const mean = (list) => (list.length === 0 ? 0 : list.reduce((x, y) => x + y, 0) / list.length);

/** How much busier the process was in the "on" beats than in the "off" ones. */
function follows(rows, c, pulse) {
  const use = pulse.map(([on, from, to]) => [on, (timeAt(rows, c, to) - timeAt(rows, c, from)) / (to - from)]);
  const of = (wanted) => mean(use.filter(([on]) => (on === 1) === wanted).map(([, u]) => u));
  return of(true) - of(false);
}

const covers = (rows, pulse) => rows.length > 5 && pulse.length > 2 && rows[0][0] <= pulse[0][1] && rows[rows.length - 1][0] >= pulse[pulse.length - 1][2];

/** `seen`: { pids, parents, rows: [[at, cpu ms of each pid…]…] }; `pulse`: [[1|0, from, to]…]. The tab's pid, or null. */
export function matchTab(seen, pulse) {
  if (seen === null || !Array.isArray(seen?.rows) || !covers(seen.rows, pulse)) return null;
  const scores = seen.pids.map((pid, i) => [pid, follows(seen.rows, i + 1, pulse)]).sort((a, b) => b[1] - a[1]);
  const [best, second] = scores;
  if (best === undefined || best[1] < CLEAR || best[1] - (second?.[1] ?? 0) < BETTER) return null;
  return best[0];
}
