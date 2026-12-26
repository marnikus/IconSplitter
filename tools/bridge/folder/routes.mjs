// tools/bridge/folder/routes.mjs — the folder reader over the helper's HTTP (2026-12-26, docs/current/sor/folder-reading.md).
//   POST /folder/open { path, proof } → { ok, key }       (proof: the empty file the page just made in that folder)
//   POST /folder/list { key, dirs? }  → { ok, dirs: [[folder, [name, size, time, …]], …] }   (a folder's size: -1)
//   POST /folder/read { key, files }  → bytes: 4 for the length of the head, the head as JSON [[size, time] | 0, …], then the texts
//   POST /folder/replace { key, files: [{ path, text }], make? } → { ok, done: ["saved" | "none" | "nowhere" | "no", …] }   (only icons' own records, save.mjs)
import { createFolderReader } from "./disk.mjs";

const MAX_BODY = 8 * 1024 * 1024, MAX_FILES = 2000;
const reader = createFolderReader();
const texts = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);

function framed(found) {
  const head = Buffer.from(JSON.stringify(found.map((f) => (f === null ? 0 : [f.bytes.length, f.mtime])))), length = Buffer.alloc(4);
  length.writeUInt32LE(head.length);
  return Buffer.concat([length, head, ...found.flatMap((f) => (f === null ? [] : [f.bytes]))]);
}

function sendBytes(res, body) {
  res.writeHead(200, { "content-type": "application/octet-stream", "content-length": body.length, "cache-control": "no-store" });
  res.end(body);
  return body.length;
}

const POSTS = {
  "/folder/open": async (b, res, json) => { const got = await reader.open(b.path, b.proof); return json(res, got.ok ? 200 : 403, got); },
  "/folder/list": async (b, res, json) => json(res, 200, { ok: true, ...await reader.list(b.key, Array.isArray(b.dirs) ? texts(b.dirs) : undefined) }),
  "/folder/replace": async (b, res, json) => json(res, 200, { ok: true, done: await reader.replace(b.key, (Array.isArray(b.files) ? b.files : []).slice(0, MAX_FILES), b.make === true) }),
  "/folder/read": async (b, res) => sendBytes(res, framed(await reader.read(b.key, texts(b.files).slice(0, MAX_FILES)))),
};

export async function handleFolder(req, res, url, { readBody, json }) {
  const work = req.method === "POST" ? POSTS[url] : undefined;
  if (work === undefined) return json(res, 404, { reason: "not found" });
  let body = null;
  try { body = JSON.parse(await readBody(req, MAX_BODY)); } catch { /* answered below */ }
  if (body === null || typeof body !== "object") return json(res, 400, { reason: "the request must be a JSON object" });
  try { return await work(body, res, json); } catch (err) { return json(res, err?.status ?? 500, { reason: err instanceof Error ? err.message : "the folder could not be read" }); }
}
