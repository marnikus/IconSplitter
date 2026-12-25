// distfresh.mjs — detects when `dist/index.html` is missing, older than `src/`,
// or stamped with a different `src/` SHA-256 (e.g. after `git pull` / `git rebase`)
// and triggers an automatic single-flight build (`npm run build` by default).
//
// 2026-11-02: a pull that changes only the APP now rebuilds the bundle while the
// helper keeps running (see server.mjs `watchAppSources`). That is what makes the
// open page reach the new build without closing the window — the helper's own
// restart is for helper code only.

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

/** The app's own inputs, repository-relative: what `npm run build` reads. */
export const APP_WATCH = Object.freeze(["src", "index.html"]);

/** `APP_WATCH` resolved under a checkout — the one list every staleness check uses. */
export function appWatchPaths(repoRoot) {
  return APP_WATCH.map((rel) => path.join(path.resolve(repoRoot), rel)).filter((p) => existsSync(p));
}

/** Every watched file with its size and time; `rel` = its name inside the watched place. */
function watchedFiles(root) {
  const files = [];
  const walk = (target, rel) => {
    const stat = statSync(target, { throwIfNoEntry: false });
    if (stat === undefined) return;
    if (!stat.isDirectory()) { files.push({ file: target, rel, size: stat.size, mtimeMs: stat.mtimeMs }); return; }
    const names = readdirSync(target).filter((n) => !n.startsWith(".") && n !== "node_modules" && n !== "dist").sort((a, b) => a.localeCompare(b));
    for (const name of names) walk(path.join(target, name), rel === "" ? name : `${rel}/${name}`);
  };
  walk(path.resolve(root), "");
  return files;
}

/** Watched places → how their files looked when they were last read, and the hash of what was read then. */
const lastRead = new Map();

/**
 * One hash over the watched files. They are read only when a name, size or time is another one than last time
 * (2026-12-25): the helper asks this every 10 s all day, and reading 1,000 files each time was most of its work.
 */
export function computeSrcFingerprint(watchPaths) {
  return fingerprintOf(watchPaths, watchPaths.map(watchedFiles));
}

function fingerprintOf(watchPaths, places) {
  const key = watchPaths.map((p) => path.resolve(p)).join("\0");
  const look = places.map((files) => files.map((f) => `${f.rel}\0${f.size}\0${f.mtimeMs}`).join("\n")).join("\n\n");
  const last = lastRead.get(key);
  if (last?.look === look) return last.digest;
  const hash = createHash("sha256");
  for (const { file, rel } of places.flat()) {
    hash.update(`${rel}\0`, "utf8");
    hash.update(readFileSync(file));
    hash.update("\0", "utf8");
  }
  const digest = hash.digest("hex");
  lastRead.set(key, { look, digest });
  return digest;
}

export function isDistStale(distHtmlPath, watchPaths) {
  const page = statSync(distHtmlPath, { throwIfNoEntry: false });
  if (page === undefined || !page.isFile() || page.size === 0) return true;
  const places = watchPaths.map(watchedFiles);
  if (places.flat().some((f) => f.mtimeMs > page.mtimeMs)) return true;
  return servedBundle(distHtmlPath)?.stamp !== fingerprintOf(watchPaths, places);
}

const STAMP_RE = /name="iconsplitter-src-hash"\s+content="([^"]+)"/;
let cachedServed = { key: null, value: null };

/**
 * The stamp written into the page the helper serves, plus the moment that file
 * was written — what the open tab compares itself against to know the bundle
 * under it changed. `null` for a dist the helper cannot read.
 * Cached by mtime+size so a page polling `/health` costs one `stat`.
 */
export function servedBundle(distHtmlPath) {
  let stat;
  try {
    stat = statSync(distHtmlPath);
  } catch {
    return null;
  }
  if (!stat.isFile() || stat.size === 0) return null;
  const key = `${distHtmlPath}\0${stat.mtimeMs}\0${stat.size}`;
  if (cachedServed.key === key) return cachedServed.value;
  let stamp = null;
  try {
    const m = STAMP_RE.exec(readFileSync(distHtmlPath, "utf8"));
    if (m !== null) stamp = m[1];
  } catch {
    return null;
  }
  const value = { stamp, builtAt: new Date(stat.mtimeMs).toISOString() };
  cachedServed = { key, value };
  return value;
}

let inFlightBuild = null;

/**
 * One build at a time, anywhere in the helper. `build.cmd` is a command LINE (a
 * shell runs it), so a launcher can point it at something other than npm; a
 * failure resolves `{ ok: false, reason }` and never throws at the caller.
 */
export function rebuildDistAsync(repoRoot, build = {}) {
  if (inFlightBuild) return inFlightBuild;
  const cmd = build.cmd ?? "npm run build";
  const cwd = build.cwd ?? repoRoot;
  inFlightBuild = new Promise((resolve) => {
    const child = spawn(cmd, { cwd, shell: true, stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (c) => { stderr += c.toString("utf8"); });
    child.on("error", (err) => resolve({ ok: false, reason: err.message }));
    child.on("close", (code) => {
      resolve(code === 0 ? { ok: true } : { ok: false, reason: stderr.trim() || `the build exited ${code}` });
    });
  }).finally(() => {
    inFlightBuild = null;
  });
  return inFlightBuild;
}
