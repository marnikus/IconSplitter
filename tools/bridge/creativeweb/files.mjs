// files.mjs — the files of the next run. A browser takes a file only from the disk, so the
// app hands each one over first; it lies in the system's temp folder, under its own name (that
// is what buyers see), until the run is over.

import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** Files nobody started a run with. */
const FORGOTTEN_MS = 3_600_000;
const NAME_MAX = 120;

/** A name for the disk: no folder in it, and nothing Windows refuses. Null = no name. */
export function fileName(raw) {
  const { name, ext } = path.parse(String(raw ?? "").split(/[\\/]/).pop() ?? "");
  // eslint-disable-next-line no-control-regex
  const clean = name.replace(/[<>:"|?*\u0000-\u001f]/g, "_").replace(/^\.+|[. ]+$/g, "").slice(0, NAME_MAX);
  return clean !== "" && /^\.(zip|jpg|svg|eps)$/i.test(ext) ? `${clean}${ext}` : null;
}

export function createFileBox(root = tmpdir(), now = Date.now) {
  let folder = null;
  let touched = 0;
  const kept = new Map();
  const clear = () => {
    if (folder !== null) rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
    folder = null;
    kept.clear();
  };
  return {
    clear,
    /** Writes one file; the word it is asked for by, or null when the name is none. `idle` = no run uses the box. */
    put(rawName, data, idle = true) {
      const name = fileName(rawName);
      if (name === null) return null;
      if (idle && now() - touched > FORGOTTEN_MS) clear();
      touched = now();
      folder ??= mkdtempSync(path.join(root, "creative-market-files-"));
      const token = randomUUID(), at = path.join(folder, token);
      mkdirSync(at);
      writeFileSync(path.join(at, name), data);
      kept.set(token, path.join(at, name));
      return token;
    },
    pathOf: (token) => kept.get(token) ?? null,
  };
}
