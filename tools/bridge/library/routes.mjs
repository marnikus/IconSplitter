// tools/bridge/library/routes.mjs — the library database over the helper's HTTP
// (2026-12-18, docs/current/sor/library-db.md). The same origin guard as every
// other route applies before this is reached (server.mjs `cors`). The database
// file is opened on the first request and kept open; a failed open is answered
// as `available: false` with the reason — the app then stays on folders.
//
//   GET  /library/status          → { ok, available, path, schema, counts } | { ok, available:false, reason }
//   POST /library/icons/put       { icons: [...] }            → { ok, saved }
//   POST /library/icons/list      {}                          → { ok, icons: [summary…] }   (no SVG code)
//   POST /library/icons/svg       { ids: [...] }              → { ok, svgs: { id: svg } }
//   POST /library/icons/docs      { id }                      → { ok, docs }
//   POST /library/icons/indexes   {}                          → { ok, indexes: { id: index document } }
//   POST /library/icons/remove    { ids }                     → { ok, removed }
//   POST /library/changes/list    { limit? }                  → { ok, changes: [{ seq, at, kind, id, op }] }   (newest first)
//   POST /library/changes/revert  { seq }                     → { ok, kind, id }   (puts that entry's "before" back)
//   POST /library/documents/put   { items: [{ key, text }] }  → { ok, saved }      (one of the app's own stores, whole)
//   POST /library/documents/get   { keys }                    → { ok, documents: { key: text } }
//   POST /library/packages/put    { items, remove? }          → { ok, saved }      (record + SVG + EPS base64; never an image)
//   POST /library/packages/list   {}                          → { ok, packages }   (no SVG / EPS content)
//   POST /library/packages/files  { id }                      → { ok, files: { svg, epsBase64 } | null }
//   POST /library/templates/put   { items, remove? }          → { ok, saved }
//   POST /library/templates/list  {}                          → { ok, templates }
//   POST /library/artboards/put   { items, remove? }          → { ok, saved }
//   POST /library/artboards/list  {}                          → { ok, artboards }

import os from "node:os";
import path from "node:path";
import { openLibrary } from "./db.mjs";

/** One import batch of SVG code and documents may be large; a whole library is sent in batches. */
export const LIBRARY_MAX_BYTES = 64 * 1024 * 1024;

/** Where the library lives unless the helper was told otherwise (`--library <file>` / ICONSPLITTER_LIBRARY). */
export function defaultLibraryFile() {
  return path.join(os.homedir(), "IconSplitter", "library.sqlite");
}

const opened = new Map();

function libraryAt(file) {
  let pending = opened.get(file);
  if (pending === undefined) { pending = openLibrary(file); opened.set(file, pending); }
  return pending;
}

/** Tests, and a helper that hands over: every open file is closed. */
export function closeLibraries() {
  for (const [file, pending] of opened) {
    opened.delete(file);
    void pending.then((got) => { if (got.ok) got.lib.close(); });
  }
}

const list = (v) => (Array.isArray(v) ? v : []);

const POSTS = {
  "/library/icons/put": (lib, b) => ({ saved: lib.putIcons(list(b.icons)) }),
  "/library/icons/list": (lib) => ({ icons: lib.listIcons() }),
  "/library/icons/svg": (lib, b) => ({ svgs: lib.iconSvgs(list(b.ids)) }),
  "/library/icons/docs": (lib, b) => ({ docs: lib.iconDocs(typeof b.id === "string" ? b.id : "") }),
  "/library/icons/indexes": (lib) => ({ indexes: lib.iconIndexes() }),
  "/library/icons/remove": (lib, b) => ({ removed: lib.removeIcons(list(b.ids)) }),
  "/library/changes/list": (lib, b) => ({ changes: lib.listChanges({ limit: Number.isInteger(b.limit) ? b.limit : 200 }) }),
  "/library/changes/revert": (lib, b) => reverted(lib.revertChange(b.seq)),
  "/library/documents/put": (lib, b) => ({ saved: lib.putDocuments(list(b.items)) }),
  "/library/documents/get": (lib, b) => ({ documents: lib.getDocuments(list(b.keys)) }),
  "/library/packages/put": (lib, b) => ({ saved: lib.putPackages({ items: list(b.items), remove: list(b.remove) }) }),
  "/library/packages/list": (lib) => ({ packages: lib.listPackages() }),
  "/library/packages/files": (lib, b) => ({ files: lib.packageFiles(b.id) }),
  "/library/templates/put": (lib, b) => ({ saved: lib.putTemplates({ items: list(b.items), remove: list(b.remove) }) }),
  "/library/templates/list": (lib) => ({ templates: lib.listTemplates() }),
  "/library/artboards/put": (lib, b) => ({ saved: lib.putArtboards({ items: list(b.items), remove: list(b.remove) }) }),
  "/library/artboards/list": (lib) => ({ artboards: lib.listArtboards() }),
};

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

/** `io`: the server's `readBody` and `json`, and the database `file`. */
export async function handleLibrary(req, res, url, io) {
  const got = await libraryAt(io.file);
  if (req.method === "GET" && url === "/library/status") {
    return io.json(res, 200, got.ok ? { ok: true, available: true, ...got.lib.status() } : { ok: true, available: false, reason: got.reason });
  }
  const work = req.method === "POST" ? POSTS[url] : undefined;
  if (work === undefined) return io.json(res, 404, { reason: "not found" });
  if (!got.ok) return io.json(res, 503, { reason: got.reason });
  const body = await bodyOf(req, io);
  if (body.error !== undefined) return io.json(res, body.error[0], { reason: body.error[1] });
  try {
    return io.json(res, 200, { ok: true, ...work(got.lib, body.value) });
  } catch (err) {
    return io.json(res, 400, { reason: err instanceof Error ? err.message : "the library refused the request" });
  }
}
