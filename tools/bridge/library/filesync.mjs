// tools/bridge/library/filesync.mjs — keeps the database's copy of the app's JSON files in step with the folders
// (2026-12-24, docs/current/sor/state-files.md). The app says which folder is open; from then on, also after the helper
// starts again, the folder is looked through once (only changed files are read) and then watched by Windows itself.
// Nothing is ever written here but the database; a folder that is not there now loses nothing.
import { watch } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { checkFolder } from "../openfolder.mjs";

/** The names the app gives its own files; any other program's JSON is not the app's business. */
const OWN = /^(export|metadata|template|sheet|icon-map|review-decisions)\.json$|\.(svg|usage|index)\.json$/i;
const PICTURE = [".png", ".jpg", ".jpeg", ".webp"];
const SKIPPED = /^(\.|node_modules$)/i;
const MAX_BYTES = 8 * 1024 * 1024, BATCH = 40;
/** After the last change; a run of the app writes many files. A folder made, renamed or removed: everything is looked at, later. */
const QUIET_MS = 500, FOLDER_MS = 3000;
/** The app's start comes first; then the folders of last time are looked through. */
const RESUME_MS = 1500;

/** `apple.json` beside `apple.png` is the app's note about that picture. */
function isOwn(name, names) {
  if (OWN.test(name)) return true;
  const base = name.toLowerCase().endsWith(".json") ? name.slice(0, -5).toLowerCase() : null;
  return base !== null && PICTURE.some((ext) => names.has(base + ext));
}

/** Every own file under the root, folder by folder: `each(relative path)`. Answers the folders that could not be read. */
async function walk(root, each, stopped) {
  const unread = [], todo = [""];
  while (todo.length > 0 && !stopped()) {
    const rel = todo.pop();
    let list;
    try { list = await readdir(path.join(root, rel), { withFileTypes: true }); } catch { unread.push(rel); continue; }
    const names = new Set(list.map((e) => e.name.toLowerCase()));
    for (const e of list) {
      const at = rel === "" ? e.name : `${rel}/${e.name}`;
      if (e.isDirectory()) { if (!SKIPPED.test(e.name)) todo.push(at); } else if (isOwn(e.name, names)) await each(at);
    }
  }
  return unread;
}

/** The text of a file that is new or changed; null = nothing to save (the same, too large, or no whole JSON: the last good text stays). */
async function readChanged(root, rel, known) {
  const at = path.join(root, rel), s = await stat(at), was = known.get(rel);
  if (s.size > MAX_BYTES || (was !== undefined && !was.gone && was.size === s.size && was.mtime === s.mtimeMs)) return null;
  const text = await readFile(at, "utf8");
  try { JSON.parse(text); } catch { return null; }
  return { path: rel, text, size: s.size, mtime: s.mtimeMs };
}

async function syncRoot(files, root, stopped) {
  if (!checkFolder(root).ok) { files.checked(root, "the folder is not there now — what was kept of it stays"); return; }
  const known = files.known(root), seen = new Set();
  let batch = [];
  const unread = await walk(root, async (rel) => {
    seen.add(rel);
    const got = await readChanged(root, rel, known).catch(() => null);
    if (got !== null) batch.push(got);
    if (batch.length >= BATCH) { await files.save(root, batch, stopped); batch = []; }
  }, stopped);
  await files.save(root, batch, stopped);
  if (stopped()) return;
  const inUnread = (p) => unread.some((d) => d === "" || p.startsWith(`${d}/`));
  files.markGone(root, [...known].filter(([p, k]) => !k.gone && !seen.has(p) && !inUnread(p)).map(([p]) => p));
  files.checked(root, unread.includes("") ? "the folder cannot be read" : null);
}

/** Only the files Windows named. */
async function syncSome(files, root, names, stopped) {
  const known = files.known(root), saved = [], gone = [];
  for (const rel of names) {
    const folder = await readdir(path.join(root, path.dirname(rel))).catch(() => []);
    if (!folder.includes(path.basename(rel))) { gone.push(rel); continue; }
    if (!isOwn(path.basename(rel), new Set(folder.map((n) => n.toLowerCase()))) || rel.split("/").some((d) => SKIPPED.test(d))) continue;
    const got = await readChanged(root, rel, known).catch(() => null);
    if (got !== null) saved.push(got);
  }
  await files.save(root, saved, stopped);
  if (stopped() || !checkFolder(root).ok) return;
  files.markGone(root, gone);
}

/** One per open database. */
export function createFileSync(files, say = console.warn) {
  const watchers = new Map(), timers = new Map(), changed = new Map(), running = new Map();
  let closed = false;
  const stopped = () => closed;

  /** One work at a time per folder, in the order it was asked for; the whole look is not queued twice. */
  function queue(root, what, work) {
    const line = running.get(root) ?? { waits: new Set(), last: Promise.resolve() };
    running.set(root, line);
    if (line.waits.has(what)) return;
    line.waits.add(what);
    line.last = line.last.then(async () => {
      line.waits.delete(what);
      if (!closed) await work();
    }).catch((err) => { if (!closed) say(`the JSON files of a folder were not looked through: ${err instanceof Error ? err.message : "unknown error"}`); });
  }
  const look = (root) => queue(root, "all", () => syncRoot(files, root, stopped));
  function lookAtChanged(root) {
    const names = changed.get(root) ?? new Set();
    changed.delete(root);
    queue(root, names, () => syncSome(files, root, names, stopped));
  }
  function later(root, what, ms, work) {
    const key = `${what} ${root}`;
    clearTimeout(timers.get(key));
    timers.set(key, setTimeout(() => { if (!closed) work(root); }, ms));
  }

  /** `name`: what changed, from Windows; null = too much at once to say. */
  function heard(root, event, name) {
    if (name !== null && /\.json$/i.test(name)) {
      changed.set(root, (changed.get(root) ?? new Set()).add(name.replaceAll("\\", "/")));
      later(root, "files", QUIET_MS, lookAtChanged);
    } else if (name === null || (event === "rename" && !/\.\w{2,5}$/.test(name))) later(root, "all", FOLDER_MS, look);
  }

  function follow(root) {
    if (watchers.has(root) || !checkFolder(root).ok) return;
    try {
      const w = watch(root, { recursive: true, persistent: false }, (event, name) => heard(root, event, name));
      w.on("error", () => { w.close(); watchers.delete(root); });
      watchers.set(root, w);
    } catch { /* it is looked through when the app opens it */ }
  }
  const start = (root) => { follow(root); look(root); };
  const inside = (root, other) => { const rel = path.relative(other, root); return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel)); };

  timers.set("resume", setTimeout(() => { if (!closed) for (const root of files.roots()) start(root); }, RESUME_MS));
  return {
    /** The app works in this folder. Answers the folder it is kept with. */
    keep(raw) {
      const got = checkFolder(raw);
      if (!got.ok) throw new Error(got.reason);
      if (path.parse(got.path).root === got.path) throw new Error("a whole drive is not kept — open the folder with the icons");
      const root = files.roots().find((r) => inside(got.path, r)) ?? got.path;
      files.useRoot(root);
      start(root);
      return root;
    },
    restore(root) { const n = files.restore(root); look(root); return n; },
    close() {
      closed = true;
      for (const t of timers.values()) clearTimeout(t);
      for (const w of watchers.values()) w.close();
    },
  };
}
