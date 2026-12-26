// tools/bridge/folder/disk.mjs — reads the user's folder for the page (2026-12-26, docs/current/sor/folder-reading.md).
// The browser answers one folder, one size, one file per call; 38,033 files are ~107,000 calls. Here the same is a listing
// and a few reads. The one thing written is an icon's own record (save.mjs).
//
// Whose folder: the app often knows a folder's path only by its name, and a copy may have the same one. So the page makes
// an empty file with a random name through the browser, and only the folder where the helper finds it is opened. That is
// also the permission: a page gets from the helper what the browser already lets it read, and no other folder.
import { randomBytes } from "node:crypto";
import { readdir, readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { checkFolder } from "../openfolder.mjs";
import { RECORD, replaceRecord } from "./save.mjs";

const PROOF = /^\.check-[0-9a-f]{32}\.tmp$/, PROOF_MS = 60_000;
/** Only the app's kinds of text; a picture is read by the browser. */
const TEXT = /\.(json|svg)$/i, NEVER = /(^|\/)secrets\.json$/i;
const MAX_BYTES = 8 * 1024 * 1024, KEYS = 64;
/** What Chrome does not show a page (its unsafe names on Windows). */
const HIDDEN = /^(desktop\.ini|thumbs\.db)$|\.(lnk|local|scf|url)$/i;
const DIRS_AT_ONCE = 32, FILES_AT_ONCE = 256, READS_AT_ONCE = 64, SAVES_AT_ONCE = 32;

async function each(list, atOnce, work) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(atOnce, list.length) }, async () => { while (next < list.length) { const i = next++; await work(list[i], i); } }));
}

/** "a/b/c" that stays inside its root. */
const isInside = (rel) => typeof rel === "string" && rel !== "" && !rel.includes("\\") && !rel.includes(":") && rel.split("/").every((p) => p !== "" && p !== "." && p !== "..");
const dirOf = (rel) => (rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "");
const failed = (status, message) => Object.assign(new Error(message), { status });

/** One folder's entries as `[name, size, time, …]`; a folder has the size -1, a file that cannot be asked -2. */
async function entriesOf(root, rel, files) {
  const row = [], subs = [];
  for (const e of await readdir(path.join(root, rel), { withFileTypes: true })) {
    if (e.isSymbolicLink()) throw failed(409, "there is a link in the folder");
    if (HIDDEN.test(e.name)) continue;
    const at = rel === "" ? e.name : `${rel}/${e.name}`;
    if (e.isDirectory()) { row.push(e.name, -1, 0); subs.push(at); } else { files.push([row, row.length + 1, at]); row.push(e.name, -2, 0); }
  }
  return { row, subs };
}

/** `wanted`: the names whose size and time are asked for; the others say -2. */
async function listing(root, starts, wanted = /./) {
  const dirs = [], files = [];
  for (let level = starts; level.length > 0;) {
    const next = [];
    await each(level, DIRS_AT_ONCE, async (rel) => {
      const { row, subs } = await entriesOf(root, rel, files);
      dirs.push([rel, row]);
      next.push(...subs);
    });
    level = next;
  }
  await each(files.filter(([row, i]) => wanted.test(row[i - 1])), FILES_AT_ONCE, async ([row, i, at]) => {
    const s = await stat(path.join(root, at)).catch(() => null);
    if (s !== null) { row[i] = s.size; row[i + 1] = Math.floor(s.mtimeMs); } // the browser cuts the time to whole milliseconds too
  });
  return dirs;
}

/** Those of the asked folders that are there and really inside: no link leads to them. */
async function present(root, asked) {
  const real = await realpath(root), found = [];
  await each([...new Set(asked.filter(isInside))], DIRS_AT_ONCE, async (rel) => {
    if (await realpath(path.join(root, rel)).catch(() => null) !== path.join(real, rel)) return;
    if ((await stat(path.join(root, rel)).catch(() => null))?.isDirectory()) found.push(rel);
  });
  return found;
}

export function createFolderReader({ now = Date.now } = {}) {
  /** key → the root, and its folders the last listing found to be real ones (not behind a link). */
  const keys = new Map();
  const opened = (key) => {
    const at = keys.get(key);
    if (at === undefined) throw failed(410, "this folder is not open (any more)");
    return at;
  };
  /** One text as it is now; null for anything else. */
  async function textOf(root, rel) {
    if (!TEXT.test(rel) || NEVER.test(rel)) return null;
    const at = path.join(root, rel);
    try {
      const s = await stat(at);
      if (!s.isFile() || s.size > MAX_BYTES) return null;
      return { size: s.size, mtime: Math.floor(s.mtimeMs), bytes: await readFile(at) };
    } catch { return null; }
  }
  /** The asked files' folders that are really inside; what no listing has seen is looked at now. */
  async function insideOf({ root, plain }, files) {
    const dirs = [...new Set(files.filter(isInside).map(dirOf))], seen = dirs.filter((d) => plain.has(d)), rest = dirs.filter((d) => !plain.has(d));
    return new Set([...seen, ...(rest.includes("") ? [""] : []), ...(rest.length === 0 ? [] : await present(root, rest))]);
  }

  return {
    async open(raw, proof) {
      const got = checkFolder(raw);
      if (!got.ok) return got;
      const s = typeof proof === "string" && PROOF.test(proof) ? await stat(path.join(got.path, proof)).catch(() => null) : null;
      if (s === null || !s.isFile() || s.size !== 0 || Math.abs(now() - s.mtimeMs) > PROOF_MS) return { ok: false, reason: "this is not the folder the page has open" };
      const key = randomBytes(16).toString("hex");
      keys.set(key, { root: got.path, plain: new Set() });
      if (keys.size > KEYS) keys.delete(keys.keys().next().value);
      return { ok: true, key };
    },
    /** `dirs`: only these folders, with all that is in them; of their pictures only the names. */
    async list(key, dirs) {
      const at = opened(key), found = dirs === undefined ? await listing(at.root, [""]) : await listing(at.root, await present(at.root, dirs), TEXT);
      at.plain = new Set(found.map(([dir]) => dir));
      return { dirs: found };
    },
    /** Per asked file `{ size, mtime, bytes }`, or null: gone, too large, or none of the app's texts. */
    async read(key, files) {
      const at = opened(key), inside = await insideOf(at, files), out = files.map(() => null);
      await each(files, READS_AT_ONCE, async (rel, i) => { if (isInside(rel) && inside.has(dirOf(rel))) out[i] = await textOf(at.root, rel); });
      return out;
    },
    /**
     * Per file `{ path, text }`: "saved", "none" (there is no such file; `make`: it is made), "nowhere" (its folder is not there
     * either) or "no" (not a record, behind a link, or held by another program).
     */
    async replace(key, files, make = false) {
      const at = opened(key), out = files.map(() => "no"), mine = files.map((f, i) => ({ rel: f?.path, text: f?.text, i })).filter((f) => isInside(f.rel) && RECORD.test(f.rel));
      const inside = await insideOf(at, mine.map((f) => f.rel));
      const gone = async (rel) => (await stat(path.join(at.root, dirOf(rel))).catch(() => null)) === null;
      await each(mine, SAVES_AT_ONCE, async ({ rel, text, i }) => {
        if (inside.has(dirOf(rel))) out[i] = await replaceRecord(path.join(at.root, rel), text, make);
        else if (await gone(rel)) out[i] = "nowhere";
      });
      return out;
    },
  };
}
