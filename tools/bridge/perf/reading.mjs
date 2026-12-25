// tools/bridge/perf/reading.mjs — two answers of the meter become one reading (2026-12-25,
// docs/current/sor/performance.md): the whole PC, and the app's part of it. Pure: no clock, no processes.

const GB = 1024;
const round = (v, digits = 2) => (v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 10 ** digits) / 10 ** digits);
const sumOf = (pairs, pids) => pairs.reduce((n, [pid, v]) => n + (pids.has(pid) ? v : 0), 0);
/** The app is a part of the PC: two readings a moment apart must not say otherwise. */
const within = (app, whole) => (whole === null ? null : Math.min(app, whole));
const NO_APP = { appCpu: null, appRam: null, appGpu: null, appGmem: null };

/** Processor time each named process used since the last answer; a new one starts at zero. */
function worked(before, now) {
  const had = new Map(before.processes.map((p) => [p[0], p[1]]));
  return now.processes.reduce((n, [pid, ms]) => n + Math.max(0, ms - (had.get(pid) ?? ms)), 0);
}

function graphicsOf(gpu, mb, owners) {
  if (gpu === null || gpu === undefined) return { gpu: null, gmem: null, appGpu: null, appGmem: null, temp: null, watts: null };
  const load = round(gpu.load), used = round(gpu.usedMb / GB);
  return { gpu: load, gmem: used, appGpu: within(round(sumOf(gpu.shares, owners)), load), appGmem: within(round(sumOf(mb, owners) / GB), used), temp: gpu.celsius, watts: gpu.watts };
}

/**
 * `before`, `now`: answers to "now" (meter.cs). `owners`: whose graphics work is the app's — the helper's own programs,
 * and Chrome's graphics process while the app is in front; null = the app's tab is not known yet: its numbers are left
 * out, never too low. Null when no time passed between the two.
 */
export function readingOf(before, now, owners) {
  const all = now.cpu[1] - before.cpu[1];
  if (all <= 0) return null;
  const cpu = round(((now.cpu[0] - before.cpu[0]) / all) * 100);
  const reading = {
    cpu, appCpu: within(round((worked(before, now) / all) * 100), cpu),
    ram: round(now.ramMb[0] / GB), appRam: round(now.processes.reduce((n, p) => n + p[2], 0) / GB),
    disk: round(now.disk?.[0]), diskBytes: round(now.disk?.[1], 0),
    ...graphicsOf(now.gpu, now.graphicsMb ?? [], owners ?? new Set()),
  };
  return owners === null ? { ...reading, ...NO_APP } : reading;
}

/** The mean of each number over the readings that have it. */
export function meanOf(readings) {
  const out = {};
  for (const key of Object.keys(readings[0] ?? {})) {
    const have = readings.map((r) => r[key]).filter((v) => v !== null);
    out[key] = have.length === 0 ? null : round(have.reduce((a, b) => a + b, 0) / have.length);
  }
  return out;
}

/** A whole minute over 90 % that still lasts: which part, and whether the app took more than half of it. */
export function overloadOf(readings, need, over) {
  if (readings.length < need) return null;
  const mean = meanOf(readings.slice(-need)), last = readings[readings.length - 1];
  for (const [part, app] of [["gpu", "appGpu"], ["cpu", "appCpu"]]) {
    if (mean[part] === null || mean[part] < over || (last[part] ?? 0) < over) continue;
    return { part, load: Math.round(mean[part]), app: mean[app] === null ? null : Math.round(mean[app]), byApp: (mean[app] ?? 0) > mean[part] / 2 };
  }
  return null;
}
