// tools/bridge/library/routes.mjs — the library database over the helper's HTTP
// (2026-12-18, docs/current/sor/library-db.md). The same origin guard as every
// other route applies before this is reached (server.mjs `cors`). The database
// file is opened on the first request and kept open; a failed open is answered
// as `available: false` with the reason — the app then stays on folders.
//
//   GET  /library/status          → { ok, available, path, schema, counts } | { ok, available:false, reason }
//   GET  /library/databases       → { ok, current, folder, pinned, databases: [{ path, name, current, exists, bytes, counts, reason }] }
//   POST /library/databases/{use,create,forget} { path } → the same list   (databases.mjs)
//   POST /library/databases/backup {}                    → { ok, file }
//   POST /library/icons/put       { icons: [...] }            → { ok, saved }
//   POST /library/icons/redraw    { id, svg, fingerprint }    → { ok, saved: 0|1 }   (an icon edited on a sheet)
//   POST /library/icons/list      { ids? }                    → { ok, icons: [summary…] }   (no SVG code)
//   POST /library/icons/saved     { ids? }                    → { ok, icons: { id: [version, "size:time", saved at, sha256 of the drawing (16 signs)] } }
//   POST /library/icons/svg       { ids: [...] }              → { ok, svgs: { id: svg } }
//   POST /library/icons/pairs     { ids? }                    → { ok, pairs: { id: { pair: document without the AI pictures' history, earlier: [version…] } } }   (history.mjs)
//   POST /library/icons/drawings  { ids }                     → { ok, drawings: { id: { version: svg } } }   (what the icon looked like before)
//   POST /library/icons/import-files { ids }                → { ok, icons, notInDatabase, drawings, pictures, kept, missing }   (every SVG version and AI picture of these icons, from their folder: iconfiles.mjs)
//   POST /library/icons/picture   { id, path, raw? }          → { ok, type, base64 }   (one AI picture of an icon, as imported; `raw`: the file itself)
//   POST /library/icons/source    { id, version }             → { ok, id, seq }   (the AI picture it is made from: a regenerated one, null = the original; iconparts.mjs)
//   POST /library/icons/part-out  { id, kind, name, show? }   → { ok, id, seq }   (one version ("svg") or AI picture ("picture") is taken out; `show`: the version in its place)
//   POST /library/icons/picture-put { id, path, base64 }      → { ok, id, seq }   (another PNG in the place of an AI picture; seq null = the very same)
//   POST /library/icons/part-step { seq, back }               → { ok, id }        (Undo / Redo of these three by their journal line)
//   POST /library/icons/version   { id, version }             → { ok, saved: 0|1 }   (that earlier drawing is the current one again)
//   POST /library/icons/index     { id, index }               → { ok, saved: 0|1 }   (its similarity index, made in the SVG builder)
//   POST /library/icons/docs      { id }                      → { ok, docs }
//   POST /library/icons/indexes   { ids? }                    → { ok, indexes: { id: index document } }
//   POST /library/icons/remove    { ids }                     → { ok, removed }
//   POST /library/icons/twins     { merge? }                  → { ok, twins: [{ keep, gone, same, sheets }], left }, with merge: true { ok, merged, redrawn, artboards, left }   (one icon under two ids: twins.mjs)
//   POST /library/icons/removed   { ids }                     → { ok, removed: { id: { at, declined } } }   (which were taken out, and when; an alias answers for its icon)
//   POST /library/changes/list    { limit? }                  → { ok, changes: [{ seq, at, kind, id, op }] }   (newest first)
//   POST /library/changes/revert  { seq }                     → { ok, kind, id }   (puts that entry's "before" back)
//   POST /library/restore         { icons?, packages? }       → { ok, icons, packages }   (what was removed last under these ids comes back; answers the ids that did)
//   POST /library/documents/put   { items: [{ key, text }] }  → { ok, saved, path } (one of the app's own stores, whole; path: the database)
//   POST /library/documents/get   { keys }                    → { ok, documents: { key: text }, path }
//   POST /library/state/get       { since? }                  → { ok, path, rev, docs: { key: { text, rev, at } } }   (state.mjs: all the app saves)
//   POST /library/state/put       { items: [{ key, text, base? }], path? } → { ok, path, before, rev, saved: { key: rev }, conflicts }
//   POST /library/state/aside     { note, items }             → { ok, kept }       (another browser's older copy, never read again)
//   POST /library/state/lease     { name, id, ms?, release? } → { ok, mine }       (lease.mjs: one window does the automatic work)
//   POST /library/cache/{get,put} { store, key, text? }, /library/cache/{list,remove} { store, prefix }   (cache.mjs: can be made again)
//   POST /library/files/keep      { root }                    → { ok, root }       (the app works in this folder: filesync.mjs)
//   POST /library/files/status {}, /library/files/restore { root } → { ok, roots: [{ root, files, missing, gone, checkedAt, note }], restored? }
//   POST /library/packages/put    { items, remove? }          → { ok, saved }      (record + SVG + EPS base64; never an image)
//   POST /library/packages/list   { shared? }                 → { ok, packages }   (no SVG / EPS content; shared: + settings { hash: settings }, named in the records)
//   POST /library/packages/files  { id }                      → { ok, files: { svg, epsBase64 } | null }
//   POST /library/packages/saved  { ids? }                    → { ok, packages: { id: what it was made from, when } }   (brief)
//   POST /library/packages/texts  { ids }                     → { ok, texts: { id: metadata block } }
//   POST /library/packages/links  { also? }                   → { ok, links: { id: what its files are of }, current }   (filelinks.mjs; only those not as they should be, and icons without files)
//   POST /library/packages/records { ids }                    → { ok, records: { id: export record }, came: { id: the one an icon without files came with } }
//   POST /library/templates/put   { items, remove? }          → { ok, saved }
//   POST /library/templates/list  {}                          → { ok, templates }
//   POST /library/artboards/put   { items, remove? }          → { ok, saved }
//   POST /library/artboards/list  {}                          → { ok, artboards }
//   POST /library/groups/list     {}                          → { ok, groups: [{ id, name, count, createdAt, updatedAt }] }   (groups.mjs; id 0 = Ungrouped, first)
//   POST /library/groups/create   { name }                    → { ok, group: { id, name } }
//   POST /library/groups/rename   { id, name }                → { ok, group: { id, name } }
//   POST /library/groups/remove   { id }                      → { ok, moved, ids, seq }   (its icons are Ungrouped; no icon is deleted)
//   POST /library/groups/move     { ids, group }              → { ok, moved, seq }   (group 0 = Ungrouped; seq null = none moved)
//   POST /library/groups/step     { seq, back }               → { ok, ids }   (Undo / Redo of a removal or a move by its journal line; ids: the icons it changed)

import os from "node:os";
import path from "node:path";
import { backUpToday } from "./autobackup.mjs";
import { cacheAnswer } from "./cache.mjs";
import { lease } from "./lease.mjs";
import { idsOf } from "./memory.mjs";
import { closeLibraries, libraryAt } from "./opened.mjs";

export { closeLibraries };

/** One import batch of SVG code and documents may be large; a whole library is sent in batches. */
export const LIBRARY_MAX_BYTES = 64 * 1024 * 1024;

/** Where the library lives unless the helper was told otherwise (`--library <file>` / ICONSPLITTER_LIBRARY). */
export function defaultLibraryFile() {
  return path.join(os.homedir(), "IconSplitter", "library.sqlite");
}

const list = (v) => (Array.isArray(v) ? v : []);

/** A page that still works for the database used before must not write into this one. */
function sameDatabase(lib, asked) {
  if (typeof asked === "string" && asked !== lib.path) throw Object.assign(new Error("the app moved to another database — reload this page"), { status: 409 });
}

const POSTS = {
  "/library/state/get": (lib, b) => ({ path: lib.path, ...lib.state.get(Number.isInteger(b.since) ? b.since : 0) }),
  "/library/state/put": (lib, b) => { sameDatabase(lib, b.path); return { path: lib.path, ...lib.state.put(list(b.items)) }; },
  "/library/state/aside": (lib, b) => ({ kept: lib.state.aside(b.note ?? "", list(b.items)) }),
  "/library/state/lease": (_lib, b) => lease(b),
  "/library/files/keep": (lib, b) => ({ root: lib.folders.keep(b.root) }),
  "/library/files/status": (lib) => ({ roots: lib.files.status() }),
  "/library/files/restore": (lib, b) => ({ restored: lib.folders.restore(String(b.root)), roots: lib.files.status() }),
  "/library/icons/put": (lib, b) => ({ saved: lib.putIcons(list(b.icons)) }),
  "/library/icons/redraw": (lib, b) => ({ saved: lib.redrawIcon(b) }),
  "/library/icons/version": (lib, b) => ({ saved: lib.showIconVersion(b) }),
  "/library/icons/index": (lib, b) => ({ saved: lib.putIconIndex(b) }),
  "/library/icons/import-files": (lib, b) => lib.importIconFiles(list(b.ids)),
  "/library/icons/picture": (lib, b) => pictureAnswer(lib.iconPicture(b.id, b.path), b.raw),
  "/library/icons/source": (lib, b) => lib.choosePicture({ id: b.id, version: b.version }),
  "/library/icons/part-out": (lib, b) => lib.takeOutPart({ id: b.id, kind: b.kind, name: b.name, show: b.show }),
  "/library/icons/picture-put": (lib, b) => lib.replacePicture({ id: b.id, path: b.path, base64: b.base64 }),
  "/library/icons/part-step": (lib, b) => lib.stepPart({ seq: b.seq, back: b.back }),
  "/library/icons/docs": (lib, b) => ({ docs: lib.iconDocs(typeof b.id === "string" ? b.id : "") }),
  "/library/icons/remove": (lib, b) => lib.takeOut({ ids: list(b.ids), declined: list(b.declined) }),
  "/library/icons/removed": (lib, b) => ({ removed: lib.iconsTakenOut(list(b.ids)) }),
  "/library/icons/twins": (lib, b) => (b.merge === true ? lib.mergeTwins() : lib.listTwins()),
  "/library/changes/list": (lib, b) => ({ changes: lib.listChanges({ limit: Number.isInteger(b.limit) ? b.limit : 200 }) }),
  "/library/changes/revert": (lib, b) => reverted(lib.revertChange(b.seq)),
  "/library/restore": (lib, b) => lib.restoreRemoved({ icons: list(b.icons), packages: list(b.packages) }),
  "/library/documents/put": (lib, b) => ({ saved: lib.putDocuments(list(b.items)), path: lib.path }),
  "/library/documents/get": (lib, b) => ({ documents: lib.getDocuments(list(b.keys)), path: lib.path }),
  "/library/packages/put": (lib, b) => ({ saved: lib.putPackages({ items: list(b.items), remove: list(b.remove) }) }),
  "/library/packages/list": (lib) => ({ packages: lib.listPackages() }),
  "/library/packages/files": (lib, b) => ({ files: lib.packageFiles(b.id) }),
  "/library/packages/texts": (lib, b) => ({ texts: lib.packageTexts(list(b.ids)) }),
  "/library/packages/links": (lib, b) => lib.openLinks({ also: list(b.also) }),
  "/library/packages/records": (lib, b) => ({ records: lib.packageRecords(list(b.ids)), came: lib.cameWith(list(b.ids)) }),
  "/library/templates/put": (lib, b) => ({ saved: lib.putTemplates({ items: list(b.items), remove: list(b.remove) }) }),
  "/library/artboards/put": (lib, b) => ({ saved: lib.putArtboards({ items: list(b.items), remove: list(b.remove) }) }),
  "/library/groups/list": (lib) => ({ groups: lib.listGroups() }),
  "/library/groups/create": (lib, b) => ({ group: lib.createGroup({ name: b.name }) }),
  "/library/groups/rename": (lib, b) => ({ group: lib.renameGroup({ id: b.id, name: b.name }) }),
  "/library/groups/remove": (lib, b) => { const out = lib.removeGroup({ id: b.id }); return { moved: out.ids.length, ...out }; },
  "/library/groups/move": (lib, b) => lib.moveToGroup({ ids: list(b.ids), group: b.group }),
  "/library/groups/step": (lib, b) => lib.stepGroups({ seq: b.seq, back: b.back }),
};

/** Lists that are kept ready as bytes (memory.mjs). `ids`: only those; without it all. */
const READY = {
  "/library/icons/list": (lib, b) => lib.ready.icons(idsOf(b.ids)),
  "/library/icons/indexes": (lib, b) => lib.ready.indexes(idsOf(b.ids)),
  "/library/icons/saved": (lib, b) => lib.ready.savedIcons(idsOf(b.ids)),
  "/library/icons/svg": (lib, b) => lib.ready.svgs(idsOf(b.ids)),
  "/library/icons/pairs": (lib, b) => lib.ready.iconPairs(idsOf(b.ids)),
  "/library/icons/drawings": (lib, b) => lib.ready.iconDrawings(idsOf(b.ids)),
  // `shared`: the page puts the records' settings back itself (src/lib/library/client.ts); an older page gets them whole
  "/library/packages/list": (lib, b) => (b.shared === true ? lib.ready.packages() : null),
  "/library/packages/saved": (lib, b) => lib.ready.savedPackages(idsOf(b.ids)),
  "/library/templates/list": (lib) => lib.ready.templates(),
  "/library/artboards/list": (lib) => lib.ready.artboards(),
};

/** A picture the database does not have is a refusal (404). `raw`: the file itself (2026-12-30: converting many from text stopped the page for 2.5 s). */
function pictureAnswer(got, raw) {
  if (got === null) throw Object.assign(new Error("the database does not have this picture"), { status: 404 });
  return raw === true ? { file: got } : { type: got.type, base64: got.bytes.toString("base64") };
}

/** A revert that names no kept entry is a refusal with its reason (400). */
function reverted(out) {
  if (!out.ok) throw new Error(out.reason);
  return { kind: out.kind, id: out.id };
}

async function bodyOf(req, io) {
  const raw = await io.readBody(req, LIBRARY_MAX_BYTES);
  if (raw === null) return { error: [413, "the request is larger than the library accepts at once — send fewer items per request"] };
  if (raw === "") return { value: {} };
  try {
    const value = JSON.parse(raw);
    return value !== null && typeof value === "object" ? { value } : { error: [400, "the request must be a JSON object"] };
  } catch {
    return { error: [400, "the request is not valid JSON"] };
  }
}

/** Choosing, making, unlisting and copying whole databases (databases.mjs). */
const DATABASES = {
  "/library/databases/use": async (dbs, b) => { await dbs.use(b.path); return dbs.list(); },
  "/library/databases/create": async (dbs, b) => { await dbs.create(b.path); return dbs.list(); },
  "/library/databases/forget": async (dbs, b) => { dbs.forget(b.path); return dbs.list(); },
  "/library/databases/backup": async (dbs) => ({ file: await dbs.backup() }),
};

async function handleDatabases(req, res, url, io) {
  if (req.method === "GET" && url === "/library/databases") return io.json(res, 200, { ok: true, ...await io.databases.list() });
  const work = req.method === "POST" ? DATABASES[url] : undefined;
  if (work === undefined) return io.json(res, 404, { reason: "not found" });
  const body = await bodyOf(req, io);
  if (body.error !== undefined) return io.json(res, body.error[0], { reason: body.error[1] });
  try {
    return io.json(res, 200, { ok: true, ...await work(io.databases, body.value) });
  } catch (err) {
    return io.json(res, 400, { reason: err instanceof Error ? err.message : "the database could not be changed" });
  }
}

async function handleCache(req, res, url, io) {
  const body = await bodyOf(req, io);
  if (body.error !== undefined) return io.json(res, body.error[0], { reason: body.error[1] });
  try {
    const out = req.method === "POST" ? await cacheAnswer(url, body.value, io.databases.folder) : null;
    return out === null ? io.json(res, 404, { reason: "not found" }) : io.json(res, 200, { ok: true, ...out });
  } catch (err) {
    return io.json(res, 503, { reason: err instanceof Error ? err.message : "the previews cannot be kept" });
  }
}

/** A ready answer and a file go out as they are; any other is written as JSON. */
function send(res, io, out) {
  if (out.file !== undefined && io.bytes !== undefined && Buffer.isBuffer(out.file.bytes)) return io.bytes(res, 200, out.file.bytes, out.file.type);
  if (!Buffer.isBuffer(out)) return io.json(res, 200, out);
  return io.bytes === undefined ? io.json(res, 200, JSON.parse(String(out))) : io.bytes(res, 200, out);
}

/** `io`: the server's `readBody`, `json` and `bytes`, and its `databases` (or one fixed database `file`). */
export async function handleLibrary(req, res, url, io) {
  if (io.databases !== undefined && url.startsWith("/library/databases")) return handleDatabases(req, res, url, io);
  if (io.databases !== undefined && url.startsWith("/library/cache/")) return handleCache(req, res, url, io);
  const current = () => io.databases?.current() ?? io.file;
  const file = current();
  const missing = io.databases?.missing() ?? null;
  const got = missing === null ? await libraryAt(file) : { ok: false, reason: missing };
  if (req.method === "GET" && url === "/library/status") {
    return io.json(res, 200, got.ok ? { ok: true, available: true, ...got.lib.status() } : { ok: true, available: false, path: file, reason: got.reason });
  }
  if (req.method !== "POST" || (POSTS[url] ?? READY[url]) === undefined) return io.json(res, 404, { reason: "not found" });
  if (!got.ok) return io.json(res, 503, { reason: got.reason });
  const body = await bodyOf(req, io);
  if (body.error !== undefined) return io.json(res, body.error[0], { reason: body.error[1] });
  // the database was switched while this request was read: it belongs to neither
  if (current() !== file) return io.json(res, 409, { reason: "the database was switched meanwhile — try again" });
  let sent;
  try {
    sent = send(res, io, READY[url]?.(got.lib, body.value) ?? { ok: true, ...(await POSTS[url](got.lib, body.value)) }); // an import reads files: it is awaited
  } catch (err) {
    return io.json(res, err?.status ?? 400, { reason: err instanceof Error ? err.message : "the library refused the request" });
  }
  if (url === "/library/state/get") backUpToday(got.lib); // after the answer: the app's start does not wait for it
  return sent;
}
