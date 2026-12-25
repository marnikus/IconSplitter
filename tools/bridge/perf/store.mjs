// tools/bridge/perf/store.mjs — the measured minutes, the app's updates and its jobs (2026-12-25,
// docs/current/sor/performance.md). One SQLite file of its own, `performance/performance.sqlite` beside the helper's
// other files: the numbers belong to this PC, not to one icon library, so another library chosen in ⚙ Databases does not
// lose them, and the daily copy of the library does not grow by them. One short row a minute, nothing is ever thrown away
// (a year of eight-hour days is about 20 MB). `null` = not measured; it is never written as 0.
import { mkdirSync } from "node:fs";
import path from "node:path";

const MIN = 60_000;
/** Both sides of a comparison are at most this long: 40 hours of work. */
const COMPARE_MAX = 2400;
/** From here a part counts as overloaded. */
export const OVER = 90;
const TWO_WEEKS = 14 * 1440;
const STEPS = [1, 5, 10, 15, 30, 60, 120, 240, 360, 720, 1440];

const NUMBERS = ["cpu", "gpu", "gmem", "ram", "disk", "disk_bytes", "temp", "watts", "app_cpu", "app_gpu", "app_gmem", "app_ram", "freeze_ms", "clicks", "click_ms"];
const FIELDS = ["cpu", "gpu", "gmem", "ram", "disk", "diskBytes", "temp", "watts", "appCpu", "appGpu", "appGmem", "appRam", "freezeMs", "clicks", "clickMs"];
const TABLES = `
CREATE TABLE IF NOT EXISTS minutes (at INTEGER PRIMARY KEY, used INTEGER NOT NULL, ${NUMBERS.map((n) => `${n} REAL`).join(", ")}, doing TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS updates (at INTEGER PRIMARY KEY, version TEXT NOT NULL, title TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS jobs (id INTEGER PRIMARY KEY, at INTEGER NOT NULL, name TEXT NOT NULL, items INTEGER NOT NULL, ms REAL NOT NULL);
CREATE INDEX IF NOT EXISTS jobs_at ON jobs (at);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);`;

/** The averages every answer is made of: freezes in seconds a minute, a click as one click. */
const AVERAGES = {
  cpu: "avg(cpu)", gpu: "avg(gpu)", gmem: "avg(gmem)", ram: "avg(ram)", disk: "avg(disk)",
  appCpu: "avg(app_cpu)", appGpu: "avg(app_gpu)", appGmem: "avg(app_gmem)", appRam: "avg(app_ram)",
  freeze: "avg(freeze_ms) / 1000", click: "sum(click_ms) / nullif(sum(clicks), 0)",
};
const NAMES = Object.keys(AVERAGES);
const SELECT = NAMES.map((n) => `round(${AVERAGES[n]}, 3) AS ${n}`).join(", ");
const minuteOf = (ms) => Math.floor(ms / MIN);
const onlyUsed = (used) => (used ? "AND used = 1" : "");

/** Minutes per point: the smallest round step that needs no more than `points` points; from two weeks on whole days. */
export function stepFor(minutes, points) {
  const least = Math.max(minutes > TWO_WEEKS ? 1440 : 0, minutes / (Math.max(1, points) + 1)); // a time that begins inside a minute has one more
  return STEPS.find((s) => s >= least) ?? Math.ceil(least / 1440) * 1440;
}

function history(db, { from, to, points, used }) {
  const [a, b] = [minuteOf(from), Math.max(minuteOf(from) + 1, Math.ceil(to / MIN))];
  const step = stepFor(b - a, points);
  const rows = db.prepare(`SELECT (at / ${step}) * ${step} AS bucket, ${SELECT}, max(doing) AS doing FROM minutes WHERE at >= ? AND at < ? ${onlyUsed(used)} GROUP BY at / ${step} ORDER BY bucket`).all(a, b);
  return { from: a * MIN, to: b * MIN, step: step * MIN, columns: ["at", ...NAMES, "doing"], rows: rows.map((r) => [r.bucket * MIN, ...NAMES.map((n) => r[n]), r.doing]) };
}

/** Minutes in a row (one calmer minute between them is still the same time) with one part over 90 %. */
function overloadsOf(db, part, { from, to, used }) {
  const rows = db.prepare(`SELECT at, ${part} AS load, app_${part} AS app FROM minutes WHERE at >= ? AND at < ? AND ${part} >= ${OVER} ${onlyUsed(used)} ORDER BY at`).all(minuteOf(from), Math.ceil(to / MIN));
  const spans = [];
  for (const r of rows) {
    const last = spans[spans.length - 1];
    if (last !== undefined && r.at - last.end <= 2) { last.end = r.at; last.list.push(r); } else spans.push({ start: r.at, end: r.at, list: [r] });
  }
  return spans.map(({ start, end, list }) => {
    const mean = (key) => Math.round(list.reduce((n, r) => n + (r[key] ?? 0), 0) / list.length);
    return { part, from: start * MIN, to: (end + 1) * MIN, byApp: mean("app") > mean("load") / 2, load: mean("load"), app: mean("app") };
  });
}

/** Seconds for 100 icons, all icons of the runs together. */
const per100 = (runs) => (runs.length === 0 ? null : Math.round((runs.reduce((n, r) => n + r.ms, 0) / runs.reduce((n, r) => n + r.items, 0)) * 10) / 100);

/** Each job before and after the update: as many runs before it as after it, at least five. */
function compareJobs(db, mark) {
  const out = {};
  for (const { name } of db.prepare("SELECT DISTINCT name FROM jobs ORDER BY name").all()) {
    const after = db.prepare("SELECT items, ms FROM jobs WHERE name = ? AND at >= ? ORDER BY at LIMIT 100").all(name, mark);
    const before = db.prepare("SELECT items, ms FROM jobs WHERE name = ? AND at < ? ORDER BY at DESC LIMIT ?").all(name, mark, Math.max(5, after.length));
    out[name] = { before: per100(before), after: per100(after) };
  }
  return out;
}

/** The same number of minutes right before and right after the update. */
function compare(db, { mark, used }) {
  const at = minuteOf(mark), only = onlyUsed(used), count = (side) => db.prepare(`SELECT count(*) AS n FROM (SELECT 1 FROM minutes WHERE ${side} ${only} LIMIT ${COMPARE_MAX})`).get(at).n;
  const minutes = Math.min(count("at < ?"), count("at >= ?"));
  const side = (where, order) => (minutes === 0 ? null : { ...db.prepare(`SELECT ${SELECT} FROM (SELECT * FROM minutes WHERE ${where} ${only} ORDER BY at ${order} LIMIT ?)`).get(at, minutes) });
  return { mark, minutes, before: side("at < ?", "DESC"), after: side("at >= ?", "ASC"), jobs: compareJobs(db, mark) };
}

function writers(db) {
  const put = db.prepare(`INSERT OR REPLACE INTO minutes (at, used, ${NUMBERS.join(", ")}, doing) VALUES (${Array(NUMBERS.length + 3).fill("?").join(", ")})`);
  const job = db.prepare("INSERT INTO jobs (at, name, items, ms) VALUES (?, ?, ?, ?)");
  const meta = db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)");
  return {
    addMinute: (m) => { put.run(minuteOf(m.at), m.used ? 1 : 0, ...FIELDS.map((f) => m[f] ?? null), m.doing ?? ""); },
    addJob: (j) => { job.run(j.at, j.name, j.items, j.ms); },
    addUpdate(u) {
      if (db.prepare("SELECT version FROM updates ORDER BY at DESC LIMIT 1").get()?.version === u.version) return;
      db.prepare("INSERT OR REPLACE INTO updates (at, version, title) VALUES (?, ?, ?)").run(u.at, u.version, u.title);
    },
    setPaused: (on) => { meta.run("paused", on ? "1" : "0"); },
  };
}

function readers(db) {
  return {
    history: (q) => history(db, q),
    overloads: (q) => ["cpu", "gpu"].flatMap((part) => overloadsOf(db, part, q)).sort((a, b) => a.from - b.from),
    compare: (q) => compare(db, q),
    jobs: ({ from, to }) => db.prepare("SELECT at, name, items, ms FROM jobs WHERE at >= ? AND at < ? ORDER BY at DESC LIMIT 2000").all(from, to).reverse()
      .map((j) => ({ at: j.at, name: j.name, items: j.items, seconds: per100([j]) })),
    lastJobs: () => Object.fromEntries(db.prepare("SELECT name, items, ms, max(at) AS at FROM jobs GROUP BY name ORDER BY name").all().map((j) => [j.name, { at: j.at, items: j.items, seconds: per100([j]) }])),
    updates: () => db.prepare("SELECT at, version, title FROM updates ORDER BY at DESC LIMIT 500").all().map((u) => ({ ...u })),
    since: () => { const at = db.prepare("SELECT min(at) AS at FROM minutes").get().at; return at === null ? null : at * MIN; },
    paused: () => db.prepare("SELECT value FROM meta WHERE key = 'paused'").get()?.value === "1",
    minute(ms) {
      const r = db.prepare("SELECT * FROM minutes WHERE at = ?").get(minuteOf(ms));
      return r === undefined ? null : { at: r.at * MIN, used: r.used, ...Object.fromEntries(FIELDS.map((f, i) => [f, r[NUMBERS[i]]])), doing: r.doing };
    },
  };
}

export const perfFileOf = (folder) => path.join(folder, "performance", "performance.sqlite");

export async function openPerfStore(file) {
  const { DatabaseSync } = await import("node:sqlite");
  mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL");
  db.exec(TABLES);
  return { path: file, ...writers(db), ...readers(db), close: () => { if (db.isOpen) db.close(); } };
}
